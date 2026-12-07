import type { CartLineOut, CartOut, PublicProductOut } from "@/lib/api";

/** The most a customer can order of one line (the server enforces it too). */
export const MAX_QUANTITY = 20;

/** How many of each product are in the cart, summed over its lines. */
export function cartQuantities(cart: CartOut | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of cart?.stores ?? []) for (const l of s.lines) out[l.product_id] = (out[l.product_id] ?? 0) + l.quantity;
  return out;
}

function linesOf(cart: CartOut | undefined, productId: string): CartLineOut[] {
  return (cart?.stores ?? []).flatMap((s) => s.lines).filter((l) => l.product_id === productId);
}

/** True when one dish is in the cart in more than one size or set of add-ons, so a "−" on its
 * card cannot know which one the customer means. */
export function hasMixedChoices(cart: CartOut | undefined, productId: string): boolean {
  const kinds = new Set(linesOf(cart, productId).map((l) => `${l.variant_name ?? ""}|${[...l.options].sort().join(",")}`));
  return kinds.size > 1;
}

function unitPrice(product: PublicProductOut): number {
  return (product.variants.find((v) => v.available) ?? product.variants[0])?.price_paise ?? 0;
}

export type QuickCartApi = {
  /** Adds `quantity` more of a dish (its first size on offer, no add-ons). */
  add: (product: PublicProductOut, quantity: number) => Promise<CartOut>;
  /** Sets one cart line's quantity; zero removes it. */
  setLine: (lineId: string, quantity: number) => Promise<CartOut>;
};

type Waiting = { product: PublicProductOut; delta: number };

/**
 * The card's "Add" and "− n +" without waiting for the server. A tap changes the number at once;
 * the taps since the last request travel together a moment later, one request at a time, so a
 * slow connection can never lose or double a tap. If the server refuses, the number goes back and
 * the customer is told.
 */
export class QuickCart {
  private readonly waitingFor = new Map<string, Waiting>();
  private readonly listeners = new Set<() => void>();
  private snapshot: Record<string, number> = {};
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;

  constructor(
    private readonly deps: {
      api: QuickCartApi;
      getCart: () => CartOut | undefined;
      setCart: (cart: CartOut) => void;
      onError: (err: unknown) => void;
      /** How long to wait for another tap before sending. */
      delayMs?: number;
    },
  ) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Taps not yet saved, per product (a stable object until it changes). */
  pending = (): Record<string, number> => this.snapshot;

  /** What the card should show: what the server has plus the taps still on their way. */
  quantity(productId: string): number {
    return (cartQuantities(this.deps.getCart())[productId] ?? 0) + (this.snapshot[productId] ?? 0);
  }

  /** The unsaved taps as a count and a price, for the cart bar and the cart badge. */
  waiting(): { count: number; paise: number } {
    let count = 0;
    let paise = 0;
    for (const w of this.waitingFor.values()) {
      count += w.delta;
      paise += w.delta * unitPrice(w.product);
    }
    return { count, paise };
  }

  change(product: PublicProductOut, next: number): void {
    const target = Math.max(0, Math.min(MAX_QUANTITY, next));
    const delta = target - this.quantity(product.id);
    if (delta === 0) return;
    const w = this.waitingFor.get(product.id);
    this.waitingFor.set(product.id, { product, delta: (w?.delta ?? 0) + delta });
    this.publish();
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.send();
    }, this.deps.delayMs ?? 250);
  }

  private publish(): void {
    const next: Record<string, number> = {};
    for (const [id, w] of this.waitingFor) {
      if (w.delta === 0) this.waitingFor.delete(id);
      else next[id] = w.delta;
    }
    this.snapshot = next;
    for (const l of this.listeners) l();
  }

  private async send(): Promise<void> {
    if (this.running) return; // the request in flight picks the new taps up when it lands
    this.running = true;
    try {
      for (;;) {
        const entry = [...this.waitingFor].find(([, w]) => w.delta !== 0);
        if (!entry) break;
        const [id, w] = entry;
        const sent = w.delta;
        try {
          let cart: CartOut | undefined;
          if (sent > 0) {
            cart = await this.deps.api.add(w.product, sent);
          } else {
            let left = -sent;
            // A line without a kitchen note goes first: a note marks one the customer cared about.
            const lines = linesOf(this.deps.getCart(), id).sort((a, b) => Number(!!a.note) - Number(!!b.note));
            for (const line of lines) {
              if (left === 0) break;
              const take = Math.min(left, line.quantity);
              cart = await this.deps.api.setLine(line.id, line.quantity - take);
              left -= take;
            }
          }
          if (cart) this.deps.setCart(cart);
          const now = this.waitingFor.get(id);
          if (now) now.delta -= sent; // taps made meanwhile stay, and go out next
          this.publish();
        } catch (err) {
          this.waitingFor.delete(id);
          this.publish();
          this.deps.onError(err);
        }
      }
    } finally {
      this.running = false;
    }
  }
}
