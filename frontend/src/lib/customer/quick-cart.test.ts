import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CartLineOut, CartOut, PublicProductOut } from "@/lib/api";
import { QuickCart, cartQuantities, hasMixedChoices } from "@/lib/customer/quick-cart";

const product = (id: string, price = 10000): PublicProductOut =>
  ({
    id,
    name: id,
    available: true,
    variants: [{ id: `${id}-v`, name: "Regular", price_paise: price, available: true }],
    option_groups: [],
  }) as unknown as PublicProductOut;

const line = (over: Partial<CartLineOut> & { id: string; product_id: string; quantity: number }): CartLineOut =>
  ({ note: null, options: [], variant_name: "Regular", unit_price_paise: 10000, ...over }) as unknown as CartLineOut;

const cartOf = (lines: CartLineOut[]): CartOut =>
  ({ stores: lines.length ? [{ store_slug: "s", lines }] : [], total_paise: 0 }) as unknown as CartOut;

/** A pretend server that takes `latency` ms per request, like a phone on mall Wi-Fi. */
function fakeServer(latency: number, start: CartLineOut[] = []) {
  let lines = start.map((l) => ({ ...l }));
  let fail = false;
  const calls: string[] = [];
  const wait = () => new Promise((r) => setTimeout(r, latency));
  return {
    calls,
    failNext: () => (fail = true),
    cart: () => cartOf(lines.map((l) => ({ ...l }))),
    api: {
      add: async (p: PublicProductOut, quantity: number) => {
        calls.push(`add ${p.id} ${quantity}`);
        await wait();
        if (fail) {
          fail = false;
          throw new Error("offline");
        }
        const found = lines.find((l) => l.product_id === p.id && !l.note);
        if (found) found.quantity += quantity;
        else lines.push(line({ id: `l-${p.id}`, product_id: p.id, quantity }));
        return cartOf(lines.map((l) => ({ ...l })));
      },
      setLine: async (lineId: string, quantity: number) => {
        calls.push(`set ${lineId} ${quantity}`);
        await wait();
        lines = lines.flatMap((l) => (l.id !== lineId ? [l] : quantity === 0 ? [] : [{ ...l, quantity }]));
        return cartOf(lines.map((l) => ({ ...l })));
      },
    },
  };
}

function setup(latency = 700, start: CartLineOut[] = []) {
  const server = fakeServer(latency, start);
  let cart: CartOut | undefined = server.cart();
  const errors: unknown[] = [];
  const quick = new QuickCart({
    api: server.api,
    getCart: () => cart,
    setCart: (c) => (cart = c),
    onError: (e) => errors.push(e),
  });
  return { server, quick, errors, cart: () => cart };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("QuickCart", () => {
  it("counts every tap, even when taps come faster than the server answers", async () => {
    const { quick, server, cart } = setup(700);
    const fries = product("fries");
    for (let n = 1; n <= 5; n++) {
      quick.change(fries, quick.quantity("fries") + 1);
      expect(quick.quantity("fries")).toBe(n); // the number moves at once
      await vi.advanceTimersByTimeAsync(200);
    }
    await vi.advanceTimersByTimeAsync(5000);
    expect(cartQuantities(cart())["fries"]).toBe(5);
    expect(quick.quantity("fries")).toBe(5);
    expect(server.calls.length).toBeLessThan(5); // fast taps travel together
  });

  it("keeps taps on a second dish while the first is still being saved", async () => {
    const { quick, cart } = setup(700);
    quick.change(product("fries"), 1);
    await vi.advanceTimersByTimeAsync(300); // the first request is in flight
    quick.change(product("rings"), 1);
    quick.change(product("rings"), 2);
    await vi.advanceTimersByTimeAsync(5000);
    expect(cartQuantities(cart())).toEqual({ fries: 1, rings: 2 });
  });

  it("takes dishes off again, the line without a kitchen note first", async () => {
    const { quick, cart, server } = setup(100, [
      line({ id: "noted", product_id: "fries", quantity: 1, note: "no salt" }),
      line({ id: "plain", product_id: "fries", quantity: 2 }),
    ]);
    const fries = product("fries");
    quick.change(fries, 2);
    quick.change(fries, 1);
    expect(quick.quantity("fries")).toBe(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(server.calls).toEqual(["set plain 0"]);
    expect(cartQuantities(cart())["fries"]).toBe(1);
  });

  it("sends nothing when the taps cancel out", async () => {
    const { quick, server } = setup(100);
    const fries = product("fries");
    quick.change(fries, 1);
    quick.change(fries, 0);
    await vi.advanceTimersByTimeAsync(2000);
    expect(server.calls).toEqual([]);
  });

  it("never goes below zero or above twenty", () => {
    const { quick } = setup();
    const fries = product("fries");
    quick.change(fries, -3);
    expect(quick.quantity("fries")).toBe(0);
    quick.change(fries, 99);
    expect(quick.quantity("fries")).toBe(20);
  });

  it("puts the number back and reports it when the server refuses", async () => {
    const { quick, server, errors } = setup(100);
    server.failNext();
    quick.change(product("fries"), 3);
    expect(quick.quantity("fries")).toBe(3);
    await vi.advanceTimersByTimeAsync(2000);
    expect(quick.quantity("fries")).toBe(0);
    expect(errors).toHaveLength(1);
  });

  it("adds what is still waiting to the cart's count and total", async () => {
    const { quick } = setup(700);
    quick.change(product("fries", 8000), 2);
    expect(quick.waiting()).toEqual({ count: 2, paise: 16000 });
    await vi.advanceTimersByTimeAsync(5000);
    expect(quick.waiting()).toEqual({ count: 0, paise: 0 });
  });
});

describe("hasMixedChoices", () => {
  it("is true only when one dish sits in the cart in different sizes or add-ons", () => {
    const same = cartOf([
      line({ id: "a", product_id: "burger", quantity: 1 }),
      line({ id: "b", product_id: "burger", quantity: 1, note: "no onion" }),
    ]);
    const mixed = cartOf([
      line({ id: "a", product_id: "burger", quantity: 1 }),
      line({ id: "b", product_id: "burger", quantity: 1, variant_name: "Large" }),
    ]);
    expect(hasMixedChoices(same, "burger")).toBe(false);
    expect(hasMixedChoices(mixed, "burger")).toBe(true);
  });
});
