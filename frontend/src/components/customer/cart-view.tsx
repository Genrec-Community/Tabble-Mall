"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { cartQueryKey, useCart } from "@/components/customer/customer-header";
import { Clock, Lock, MapPin, Plus, ShoppingBag } from "lucide-react";
import { CouponBox } from "@/components/customer/coupon-box";
import { GoesWellWith } from "@/components/customer/goes-well-with";
import { GroupOrderCard } from "@/components/customer/group-order-card";
import { StoreLogo } from "@/components/customer/store-logo";
import { PickupTime } from "@/components/customer/pickup-time";
import {
  FoodMark,
  LUX_PRIMARY,
  QuickAdd,
  Skeleton,
  withVariant,
} from "@/components/customer/lux";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  cartClearCart,
  cartUpdateLine,
  ordersCheckout,
  publicPublicStores,
  type CartLineOut,
  type CartOut,
} from "@/lib/api";
import { ApiError, ensureOk, unwrap } from "@/lib/api-error";
import { useCustomerSession } from "@/lib/auth/customer-session";
import { formatPrice } from "@/lib/money";
import { usePayOrder } from "@/lib/payments/use-pay-order";

const PROBLEMS = {
  unavailable: "No longer available",
  sold_out: "Sold out",
  store_closed: "This store is not taking orders",
} as const;

export function CartView({ mallSlug }: { mallSlug: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { status, me } = useCustomerSession();
  const cart = useCart(mallSlug);
  // One key per attempt, reused if the customer taps twice or the network drops mid-request.
  const idempotencyKey = useRef(crypto.randomUUID());
  // Schedule ahead: null = as soon as it's ready.
  const [pickupAt, setPickupAt] = useState<string | null>(null);

  useEffect(() => {
    if (status === "anon")
      router.replace(`/account/login?next=/m/${mallSlug}/cart`);
  }, [status, router, mallSlug]);

  const pay = usePayOrder({ name: me?.name });
  // Where to collect each restaurant's part (the cart itself doesn't carry it).
  const counters = useQuery({
    queryKey: ["store-cards", mallSlug],
    queryFn: async () => unwrap(await publicPublicStores({ path: { mall_slug: mallSlug } })),
    staleTime: 5 * 60_000,
  });
  const logoOf = new Map((counters.data ?? []).map((s) => [s.slug, s.logo_url] as const));
  const counterOf = new Map((counters.data ?? []).map((s) => [s.slug, s.pickup_point] as const));
  const setCart = (next: CartOut) =>
    queryClient.setQueryData(cartQueryKey(mallSlug), next);

  // A line's − / + moves at once; the last number tapped is saved a moment later, one request at
  // a time, so fast taps are never dropped and answers cannot land out of order.
  const [draft, setDraft] = useState<Record<string, number>>({});
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const forget = (id: string, sent: number) =>
    setDraft((d) => {
      if (d[id] !== sent) return d; // tapped again meanwhile: that number is still on its way
      const rest = { ...d };
      delete rest[id];
      return rest;
    });
  const setLineQuantity = (id: string, quantity: number) => {
    setDraft((d) => ({ ...d, [id]: quantity }));
    clearTimeout(timers.current.get(id));
    timers.current.set(
      id,
      setTimeout(() => {
        timers.current.delete(id);
        queue.current = queue.current.then(async () => {
          try {
            setCart(unwrap(await cartUpdateLine({ path: { mall_slug: mallSlug, line_id: id }, body: { quantity } })));
          } catch (err) {
            toast.error(err instanceof ApiError ? (err.detail ?? err.title) : "Could not update the cart.");
            void queryClient.invalidateQueries({ queryKey: cartQueryKey(mallSlug) });
          }
          forget(id, quantity);
        });
      }, 300),
    );
  };
  const saving = Object.keys(draft).length > 0;

  const clear = useMutation({
    mutationFn: async () =>
      ensureOk(await cartClearCart({ path: { mall_slug: mallSlug } })),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: cartQueryKey(mallSlug) }),
  });

  const checkout = useMutation({
    mutationFn: async () =>
      unwrap(
        await ordersCheckout({
          path: { mall_slug: mallSlug },
          headers: { "idempotency-key": idempotencyKey.current },
          body: { pickup_at: pickupAt },
        }),
      ),
    onSuccess: async (order) => {
      idempotencyKey.current = crypto.randomUUID();
      // Online payment: open the checkout now. If it is closed, the order page offers it again.
      if (order.payment?.zoho)
        await pay.mutateAsync(order).catch(() => undefined);
      void queryClient.invalidateQueries({ queryKey: cartQueryKey(mallSlug) });
      router.push(`/account/orders/${order.id}`);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === "payment_failed")
        idempotencyKey.current = crypto.randomUUID();
      toast.error(
        err instanceof ApiError
          ? (err.detail ?? err.title)
          : "Could not place the order.",
      );
      void queryClient.invalidateQueries({ queryKey: cartQueryKey(mallSlug) });
    },
  });

  if (status !== "authed" || cart.isLoading) return <CartSkeleton />;
  const data = cart.data;
  if (!data || data.stores.length === 0) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-col items-center gap-3 px-4 py-20 text-center">
        <span className="lux-plate flex size-24 items-center justify-center rounded-full">
          <ShoppingBag className="size-10 text-lux-orange" aria-hidden="true" />
        </span>
        <h1 className="font-display text-2xl font-semibold">Your cart</h1>
        <p className="font-semibold">Your cart is empty</p>
        <p className="text-muted-foreground">Your cart is waiting for something tasty.</p>
        <Link
          href={`/m/${mallSlug}`}
          className={cn(LUX_PRIMARY, "mt-2 inline-flex min-h-12 items-center px-6 text-sm")}
        >
          Browse restaurants
        </Link>
      </main>
    );
  }
  const needsPhone = !!me && !me.has_phone;
  const shown = (l: CartLineOut) => draft[l.id] ?? l.quantity;
  const count = data.stores.reduce(
    (n, s) => n + s.lines.reduce((m, l) => m + shown(l), 0),
    0,
  );

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pt-5 pb-8 lg:pt-8 lg:pb-16">
      <header className="mb-6">
        <ol aria-label="Steps" className="mb-4 flex items-center gap-2 text-[0.8125rem] font-semibold">
          {["Cart", "Pay", "Collect"].map((step, i) => (
            <li key={step} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden="true" className="h-0.5 w-8 rounded-full bg-border" />}
              <span
                aria-current={i === 0 ? "step" : undefined}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3 py-1.5",
                  i === 0 ? "bg-nav-pill" : "bg-secondary text-muted-foreground",
                )}
              >
                <span aria-hidden="true">{i + 1}</span> {step}
              </span>
            </li>
          ))}
        </ol>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Your cart</h1>
        <p className="text-sm text-muted-foreground">
          {count} {count === 1 ? "item" : "items"} from {data.stores.length}{" "}
          {data.stores.length === 1 ? "restaurant" : "restaurants"}. You pay once, then
          collect at each counter with one 4-digit code.
        </p>
      </header>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-10">
        <div className="min-w-0 space-y-5">
          {data.stores.map((store) => (
            <section
              key={store.store_slug}
              aria-label={store.store_name}
              className="lux-card space-y-3 rounded-3xl p-4 sm:p-6"
            >
              <div className="flex items-center gap-3">
                <StoreLogo name={store.store_name} logoUrl={logoOf.get(store.store_slug) ?? null} size="size-12" />
                <div className="min-w-0 flex-1">
                  <h2 className="font-display truncate text-lg leading-tight font-semibold">
                    <Link href={`/m/${mallSlug}/s/${store.store_slug}`} className="hover:text-lux-orange">
                      {store.store_name}
                    </Link>
                  </h2>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[0.8125rem] text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                      Collect at {counterOf.get(store.store_slug) ?? "the restaurant's counter"}
                    </span>
                    <span className="flex items-center gap-1 font-semibold text-foreground">
                      <Clock className="size-3.5 text-lux-orange" aria-hidden="true" /> ~{store.prep_minutes} min
                    </span>
                  </p>
                </div>
              </div>
              {!store.accepting_orders && (
                <p className="text-xs text-destructive">
                  {PROBLEMS.store_closed}
                </p>
              )}
              <ul className="divide-y divide-border">
                {store.lines
                  .filter((line) => shown(line) > 0)
                  .map((line) => (
                    <LineRow
                      key={line.id}
                      line={line}
                      quantity={shown(line)}
                      onQuantity={(quantity) => setLineQuantity(line.id, quantity)}
                    />
                  ))}
              </ul>
              <p className="flex justify-between border-t border-border pt-2 text-sm">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="font-semibold">
                  {formatPrice(store.subtotal_paise)}
                </span>
              </p>
              {(store.discounts ?? []).map((d) => (
                <p key={`${d.kind}-${d.name}`} className="flex justify-between text-sm text-status-ready">
                  <span>{d.kind === "combo" ? "Combo" : "Offer"}: {d.name}</span>
                  <span>−{formatPrice(d.amount_paise)}</span>
                </p>
              ))}
            </section>
          ))}
          <Link
            href={`/m/${mallSlug}`}
            className="btn-quiet btn-motion flex min-h-12 items-center justify-center gap-1.5 rounded-full text-sm font-semibold"
          >
            <Plus className="size-4" aria-hidden="true" /> Add from another
            restaurant
          </Link>
          <GoesWellWith mallSlug={mallSlug} cart={data} />
        </div>
        <aside className="space-y-4 lg:sticky lg:top-24">
          <GroupOrderCard mallSlug={mallSlug} cart={data} />
          <PickupTime
            mallSlug={mallSlug}
            cartVersion={count}
            value={pickupAt}
            onChange={setPickupAt}
          />
          <CouponBox mallSlug={mallSlug} cart={data} onCart={setCart} />
          <section
            aria-label="Bill"
            className="ticket-wrap text-sm"
          >
            <div className="receipt space-y-2.5 rounded-t-3xl px-5 pt-5 pb-7 sm:px-6">
            <h2 className="font-display text-lg font-semibold">Bill</h2>
            {data.stores.length > 1 &&
              data.stores.map((s) => (
                <p
                  key={s.store_slug}
                  className="flex justify-between text-muted-foreground"
                >
                  <span>{s.store_name}</span>
                  <span>{formatPrice(s.subtotal_paise)}</span>
                </p>
              ))}
            <p className="flex justify-between text-muted-foreground">
              <span>Item total</span>
              <span>{formatPrice(data.items_total_paise ?? data.total_paise)}</span>
            </p>
            {!!data.discount_paise && (
              <p className="flex justify-between font-semibold text-status-ready">
                <span>Offers and combos</span>
                <span>−{formatPrice(data.discount_paise)}</span>
              </p>
            )}
            <p className="flex justify-between text-muted-foreground">
              <span>Platform fee</span>
              <span>
                <span className="font-semibold text-status-ready">₹0 · Free</span>
              </span>
            </p>
            <p className="perforation font-display flex justify-between pt-3 text-xl font-bold">
              <span>To pay</span>
              <span className="num">
                {formatPrice(data.total_paise)}
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              Prices include GST. MallT charges no fee. Pickup only: no delivery.
            </p>
            </div>
          </section>
          {needsPhone && (
            <p
              role="alert"
              className="rounded-2xl bg-destructive/10 p-4 text-sm font-medium text-destructive"
            >
              Please{" "}
              <Link href="/account" className="underline">
                verify your mobile number
              </Link>{" "}
              before ordering.
            </p>
          )}
          {!data.can_checkout && (
            <p
              role="alert"
              className="rounded-2xl bg-destructive/10 p-4 text-sm font-medium text-destructive"
            >
              Remove the unavailable items to continue.
            </p>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => clear.mutate()}
            disabled={clear.isPending}
            className="w-full text-muted-foreground"
          >
            Clear cart
          </Button>
          {/* One pay button: in the summary column on a wide screen, pinned to the bottom on a phone. */}
          <div className="pay-bar z-40">
            <Button
              onClick={() => checkout.mutate()}
              disabled={
                !data.can_checkout ||
                needsPhone ||
                saving ||
                checkout.isPending ||
                pay.isPending
              }
              className={cn(
                LUX_PRIMARY,
                "mx-auto flex h-14 w-full max-w-md text-base lg:max-w-none",
              )}
            >
              {checkout.isPending || pay.isPending
                ? "Placing your order…"
                : saving
                  ? "Updating your cart…"
                  : `Place order and pay · ${formatPrice(data.total_paise)}`}
            </Button>
            <p className="mt-1.5 flex items-center justify-center gap-1 text-[0.8125rem] text-muted-foreground">
              <Lock className="size-3" aria-hidden="true" /> Secure payment. Your pickup code appears as soon as it&apos;s paid.
            </p>
          </div>
        </aside>
      </div>
    </main>
  );
}

function LineRow({
  line,
  quantity,
  onQuantity,
}: {
  line: CartLineOut;
  /** What to show: the saved quantity, or the one just tapped and on its way. */
  quantity: number;
  onQuantity: (q: number) => void;
}) {
  return (
    <li className="flex items-center gap-3 py-3">
      <FoodMark diet={line.diet} size={14} />
      <div className="min-w-0 flex-1">
        <p className="leading-snug font-medium">
          {withVariant(line.product_name, line.variant_name)}
        </p>
        {line.options.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {line.options.join(", ")}
          </p>
        )}
        {line.note && (
          <p className="text-xs text-muted-foreground">Note: {line.note}</p>
        )}
        {line.problem && (
          <p className="text-xs text-destructive">{PROBLEMS[line.problem]}</p>
        )}
      </div>
      <QuickAdd
        name={line.product_name}
        quantity={quantity}
        disabled={!!line.problem}
        onChange={onQuantity}
      />
      <span className="num w-16 shrink-0 text-right font-semibold">
        {formatPrice(quantity === line.quantity ? line.line_total_paise : line.unit_price_paise * quantity)}
      </span>
    </li>
  );
}

function CartSkeleton() {
  return (
    <main
      role="status"
      aria-label="Loading your cart"
      className="mx-auto w-full max-w-md space-y-4 px-4 pt-8"
    >
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-40" />
      <Skeleton className="h-28" />
    </main>
  );
}
