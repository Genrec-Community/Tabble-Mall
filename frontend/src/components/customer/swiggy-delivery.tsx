"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Bike, ExternalLink, MapPin } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FoodMark, LUX_PRIMARY, QuickAdd, Skeleton } from "@/components/customer/lux";
import { PoweredBySwiggy } from "@/components/customer/swiggy-badge";
import {
  swiggyAddresses,
  swiggyConnect,
  swiggyDisconnect,
  swiggyGetStatus,
  swiggyMenu,
  swiggyPlaceOrder,
  swiggyRestaurants,
  swiggySetCart,
  swiggyTrack,
  type SwiggyCartOut,
  type SwiggyOrderOut,
  type SwiggyRestaurantOut,
} from "@/lib/api";
import { ApiError, ensureOk, unwrap } from "@/lib/api-error";
import { useCustomerSession } from "@/lib/auth/customer-session";
import { formatPrice } from "@/lib/money";
import { cn } from "@/lib/utils";

const message = (e: unknown) => (e instanceof ApiError ? (e.detail ?? e.title) : "Something went wrong. Please try again.");
const isLost = (e: unknown) => e instanceof ApiError && e.code === "swiggy_not_connected";
const BUTTON = cn(LUX_PRIMARY, "inline-flex min-h-12 cursor-pointer items-center justify-center px-6 text-sm disabled:cursor-not-allowed disabled:opacity-50");
const QUIET = "btn-quiet inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm font-medium";

/** Food delivery through the customer's own Swiggy account: sign in, pick an address and one of
 * the mall's restaurants, build the cart, confirm the total, track. Swiggy takes and delivers the
 * order; MallT keeps none of it. Every step carries Swiggy's attribution. */
export function SwiggyDelivery({ mallSlug, mallName, stores }: { mallSlug: string; mallName: string; stores: string[] }) {
  const { status } = useCustomerSession();
  const here = `/m/${mallSlug}/delivery`;
  const link = useQuery({
    queryKey: ["swiggy", "status"],
    queryFn: async () => unwrap(await swiggyGetStatus()).connected,
    enabled: status === "authed",
    retry: false,
  });
  const connect = useMutation({
    mutationFn: async () => unwrap(await swiggyConnect({ body: { return_to: here } })).authorize_url,
    onSuccess: (url) => window.location.assign(url),
    onError: (e) => toast.error(message(e)),
  });

  return (
    <main className="mx-auto w-full max-w-2xl space-y-4 px-4 pt-4 pb-24">
      <header className="space-y-2">
        <Link href={`/m/${mallSlug}`} className={QUIET}>
          <ArrowLeft className="size-4" aria-hidden="true" /> {mallName}
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">Order food with Swiggy</h1>
          <PoweredBySwiggy />
        </div>
        {!link.data && (
          <p className="text-sm text-muted-foreground">
            Browse restaurants and order food through Swiggy, right here in MallT. Swiggy takes the order and delivers it; you
            pay the rider in cash.
          </p>
        )}
      </header>

      {status === "loading" || (status === "authed" && link.isLoading) ? (
        <div role="status" aria-label="Loading" className="space-y-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : status === "anon" ? (
        <Card icon>
          <p className="font-display text-xl font-semibold">Sign in to MallT first</p>
          <p className="max-w-xs text-sm text-muted-foreground">Then connect your Swiggy account to order.</p>
          <Link href={`/account/login?next=${encodeURIComponent(here)}`} className={BUTTON}>
            Sign in
          </Link>
        </Card>
      ) : link.isError ? (
        <Card icon>
          <p role="alert" className="text-sm text-muted-foreground">{message(link.error)}</p>
        </Card>
      ) : !link.data ? (
        <Card icon>
          <p className="font-display text-xl font-semibold">Connect your Swiggy account</p>
          <p className="max-w-xs text-sm text-muted-foreground">
            You sign in on Swiggy with your phone number. MallT never sees your Swiggy password or code, and you can disconnect at
            any time.
          </p>
          <button type="button" className={BUTTON} disabled={connect.isPending} onClick={() => connect.mutate()}>
            Continue with Swiggy
          </button>
        </Card>
      ) : (
        <Connected stores={stores} />
      )}
    </main>
  );
}

function Card({ children, icon }: { children: React.ReactNode; icon?: boolean }) {
  return (
    <div className="lux-card flex flex-col items-center gap-3 rounded-3xl px-6 py-10 text-center">
      {icon && (
        <span className="well flex size-14 items-center justify-center rounded-full">
          <Bike className="size-7" aria-hidden="true" />
        </span>
      )}
      {children}
    </div>
  );
}

function Connected({ stores }: { stores: string[] }) {
  const qc = useQueryClient();
  const [chosenAddress, setAddress] = useState<string | null>(null);
  const [search, setSearch] = useState<string | null>(stores[0] ?? null);
  const [restaurant, setRestaurant] = useState<SwiggyRestaurantOut | null>(null);
  const [order, setOrder] = useState<SwiggyOrderOut | null>(null);
  // A lost Swiggy session shows the connect card again.
  const lost = (e: unknown) => {
    if (isLost(e)) void qc.invalidateQueries({ queryKey: ["swiggy", "status"] });
  };

  const addresses = useQuery({
    queryKey: ["swiggy", "addresses"],
    queryFn: async () => unwrap(await swiggyAddresses()),
    retry: false,
  });
  const addressesLost = addresses.isError && isLost(addresses.error);
  useEffect(() => {
    if (addressesLost) void qc.invalidateQueries({ queryKey: ["swiggy", "status"] });
  }, [addressesLost, qc]);
  const list = addresses.data?.addresses ?? [];
  const addressId = chosenAddress ?? addresses.data?.default_address_id ?? list[0]?.id ?? null;

  const found = useQuery({
    queryKey: ["swiggy", "restaurants", addressId, search],
    queryFn: async () =>
      unwrap(await swiggyRestaurants({ query: { address_id: addressId!, query: search! } })).restaurants,
    enabled: !!addressId && !!search && !restaurant && !order,
    retry: false,
  });
  const disconnect = useMutation({
    mutationFn: async () => ensureOk(await swiggyDisconnect()),
    onSuccess: () => qc.removeQueries({ queryKey: ["swiggy"] }),
  });

  if (order) return <Placed order={order} onDone={() => { setOrder(null); setRestaurant(null); }} />;
  if (addresses.isLoading) return <Skeleton className="h-28" />;
  if (addresses.isError)
    return (
      <Card icon>
        <p role="alert" className="text-sm text-muted-foreground">{message(addresses.error)}</p>
      </Card>
    );
  if (!addressId)
    return (
      <Card icon>
        <p className="font-display text-xl font-semibold">No saved address on Swiggy</p>
        <p className="max-w-xs text-sm text-muted-foreground">Add a delivery address in the Swiggy app, then come back.</p>
      </Card>
    );
  if (restaurant)
    return <Restaurant addressId={addressId} restaurant={restaurant} onBack={() => setRestaurant(null)} onPlaced={setOrder} onLost={lost} />;

  return (
    <div className="space-y-4">
      <label className="lux-card flex items-center gap-3 rounded-3xl px-4 py-3">
        <MapPin className="size-5 shrink-0 text-brand-text" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-muted-foreground">Deliver to</span>
          <select
            value={addressId}
            onChange={(e) => setAddress(e.target.value)}
            className="min-h-11 w-full cursor-pointer truncate bg-transparent font-medium outline-none"
          >
            {list.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label ? `${a.label}: ` : ""}
                {a.line}
              </option>
            ))}
          </select>
        </span>
      </label>

      <section aria-labelledby="swiggy-pick" className="space-y-3">
        <h2 id="swiggy-pick" className="font-display text-xl font-semibold">Which restaurant?</h2>
        <ul className="fade-right flex gap-2 overflow-x-auto pb-1">
          {stores.map((name) => (
            <li key={name} className="shrink-0">
              <button
                type="button"
                aria-pressed={search === name}
                onClick={() => setSearch(name)}
                className={cn("chip min-h-11 cursor-pointer rounded-full px-4 text-sm font-medium", search === name && "lux-gradient")}
              >
                {name}
              </button>
            </li>
          ))}
        </ul>
        {found.isLoading && <Skeleton className="h-24" />}
        {found.isError && <p role="alert" className="text-sm text-muted-foreground">{message(found.error)}</p>}
        {found.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">Swiggy has no match for {search} that delivers to this address.</p>
        )}
        <ul className="space-y-3">
          {found.data?.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                disabled={!r.open}
                onClick={() => setRestaurant(r)}
                className="lux-card lift flex w-full cursor-pointer items-center gap-3 rounded-3xl p-4 text-left disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{r.name}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {[r.area, r.cuisines.join(", ")].filter(Boolean).join(" · ")}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {r.open ? [r.rating ? `${r.rating} stars` : null, r.delivery_time].filter(Boolean).join(" · ") : "Closed on Swiggy right now"}
                  </span>
                </span>
                <PoweredBySwiggy className="hidden sm:inline-flex" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <p className="text-sm text-muted-foreground">
        Restaurants, prices and delivery times come from Swiggy and can differ from pickup at the mall.{" "}
        <button type="button" className="cursor-pointer underline" onClick={() => disconnect.mutate()}>
          Disconnect Swiggy
        </button>
      </p>
    </div>
  );
}

function Restaurant({
  addressId,
  restaurant,
  onBack,
  onPlaced,
  onLost,
}: {
  addressId: string;
  restaurant: SwiggyRestaurantOut;
  onBack: () => void;
  onPlaced: (order: SwiggyOrderOut) => void;
  onLost: (e: unknown) => void;
}) {
  const [qty, setQty] = useState<Record<string, number>>({});
  const [cart, setCart] = useState<SwiggyCartOut | null>(null);
  const menu = useQuery({
    queryKey: ["swiggy", "menu", addressId, restaurant.id],
    queryFn: async () => unwrap(await swiggyMenu({ path: { restaurant_id: restaurant.id }, query: { address_id: addressId } })),
    retry: false,
  });
  const fail = (e: unknown) => {
    onLost(e);
    toast.error(message(e));
  };
  const review = useMutation({
    mutationFn: async () =>
      unwrap(
        await swiggySetCart({
          body: {
            address_id: addressId,
            restaurant_id: restaurant.id,
            restaurant_name: restaurant.name,
            items: Object.entries(qty)
              .filter(([, n]) => n > 0)
              .map(([menu_item_id, quantity]) => ({ menu_item_id, quantity })),
          },
        }),
      ),
    onSuccess: setCart,
    onError: fail,
  });
  const place = useMutation({
    mutationFn: async (toPay: number) =>
      unwrap(await swiggyPlaceOrder({ body: { address_id: addressId, confirmed_to_pay_paise: toPay } })),
    onSuccess: onPlaced,
    onError: (e) => {
      // The total moved or a dish ran out: show Swiggy's cart again before asking once more.
      if (e instanceof ApiError && e.code === "swiggy_cart_changed") review.mutate();
      fail(e);
    },
  });
  const count = Object.values(qty).reduce((a, n) => a + n, 0);
  const inCart = cart !== null;
  useEffect(() => window.scrollTo({ top: 0 }), [inCart]); // each step starts at its top

  if (cart)
    return (
      <section aria-labelledby="swiggy-cart" className="space-y-4">
        <button type="button" className={QUIET} onClick={() => setCart(null)}>
          <ArrowLeft className="size-4" aria-hidden="true" /> Change dishes
        </button>
        <div className="lux-card space-y-3 rounded-3xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="swiggy-cart" className="font-display text-xl font-semibold">{cart.restaurant_name ?? restaurant.name}</h2>
            <PoweredBySwiggy />
          </div>
          <ul className="space-y-2">
            {cart.items.map((i) => (
              <li key={i.menu_item_id} className="flex justify-between gap-3">
                <span>
                  {i.quantity} × {i.name}
                  {!i.in_stock && <span className="text-destructive"> (not available)</span>}
                </span>
                <span>{formatPrice(i.total_paise)}</span>
              </li>
            ))}
          </ul>
          <dl className="space-y-1 border-t border-card-edge pt-3 text-sm text-muted-foreground">
            <Row label="Dishes" paise={cart.item_total_paise} />
            <Row label="Delivery" paise={cart.delivery_paise} />
            <Row label="Taxes and charges" paise={cart.taxes_paise} />
            <div className="flex justify-between pt-1 text-base font-semibold text-foreground">
              <dt>To pay in cash</dt>
              <dd>{formatPrice(cart.to_pay_paise)}</dd>
            </div>
          </dl>
        </div>
        {!cart.can_order && (
          <p role="alert" className="text-sm text-muted-foreground">
            {cart.items.length === 0
              ? "Swiggy could not add these dishes."
              : cart.to_pay_paise > cart.max_order_paise
                ? `Orders placed here can be up to ${formatPrice(cart.max_order_paise)}. Remove something, or use the Swiggy app.`
                : "Cash on delivery is not available for this order. Finish it in the Swiggy app."}
          </p>
        )}
        <ConfirmDialog
          trigger={
            <button type="button" className={cn(BUTTON, "w-full")} disabled={!cart.can_order || place.isPending}>
              Place order · {formatPrice(cart.to_pay_paise)} cash on delivery
            </button>
          }
          title="Place this Swiggy order?"
          description={`${cart.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")} from ${cart.restaurant_name ?? restaurant.name}. You pay ${formatPrice(cart.to_pay_paise)} in cash when Swiggy delivers. To cancel later, use the Swiggy app.`}
          confirmLabel="Place order"
          onConfirm={() => place.mutateAsync(cart.to_pay_paise).catch(() => undefined)}
        />
      </section>
    );

  return (
    <section aria-labelledby="swiggy-menu" className="space-y-4">
      <button type="button" className={QUIET} onClick={onBack}>
        <ArrowLeft className="size-4" aria-hidden="true" /> Restaurants
      </button>
      <h2 id="swiggy-menu" className="font-display text-2xl font-semibold">{restaurant.name}</h2>
      {menu.isLoading && <Skeleton className="h-40" />}
      {menu.isError && <p role="alert" className="text-sm text-muted-foreground">{message(menu.error)}</p>}
      {menu.data?.categories.map((c) => (
        <div key={c.title} className="lux-card rounded-3xl p-4">
          <h3 className="font-display text-lg font-semibold">{c.title}</h3>
          <ul className="divide-y divide-card-edge">
            {c.items.map((d) => (
              <li key={d.id} className="flex items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 font-medium">
                    {d.is_veg !== null && <FoodMark diet={d.is_veg ? "veg" : "nonveg"} />}
                    {d.name}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {d.price_paise !== null ? formatPrice(d.price_paise) : ""}
                    {!d.in_stock ? " · Not available" : d.customisable ? " · Has options: order this one in the Swiggy app" : ""}
                  </span>
                </span>
                {d.in_stock && !d.customisable && (
                  <QuickAdd name={d.name} quantity={qty[d.id] ?? 0} onChange={(n) => setQty((q) => ({ ...q, [d.id]: n }))} />
                )}
              </li>
            ))}
          </ul>
          {c.more_on_swiggy && <p className="pt-2 text-sm text-muted-foreground">More dishes in this section are in the Swiggy app.</p>}
        </div>
      ))}
      {count > 0 && (
        <div className="sticky bottom-20 lg:bottom-4">
          <button type="button" className={cn(BUTTON, "shadow-float w-full")} disabled={review.isPending} onClick={() => review.mutate()}>
            Review {count} {count === 1 ? "dish" : "dishes"}
          </button>
        </div>
      )}
    </section>
  );
}

function Row({ label, paise }: { label: string; paise: number }) {
  return (
    <div className="flex justify-between">
      <dt>{label}</dt>
      <dd>{formatPrice(paise)}</dd>
    </div>
  );
}

function Placed({ order, onDone }: { order: SwiggyOrderOut; onDone: () => void }) {
  useEffect(() => window.scrollTo({ top: 0 }), []);
  const live = useQuery({
    queryKey: ["swiggy", "track", order.order_id],
    queryFn: async () => unwrap(await swiggyTrack({ path: { order_id: order.order_id } })),
    refetchInterval: 20_000, // Swiggy asks for no faster than every 10 seconds
    retry: false,
  });
  const ended = live.data?.status === "NOT_ACTIVE";
  return (
    <section aria-labelledby="swiggy-placed" className="lux-card space-y-3 rounded-3xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="swiggy-placed" className="font-display text-2xl font-semibold">Order placed</h2>
        <PoweredBySwiggy />
      </div>
      <p>
        {order.restaurant_name ?? "Your restaurant"}
        {order.total_paise !== null && ` · ${formatPrice(order.total_paise)} cash on delivery`}
      </p>
      <p role="status" className="font-medium">
        {ended ? "This order is no longer being tracked." : (live.data?.title ?? "Swiggy has your order.")}
        {!ended && (live.data?.eta ?? order.eta) ? ` · ${live.data?.eta ?? order.eta}` : ""}
      </p>
      {live.data?.subtitle && <p className="text-sm text-muted-foreground">{live.data.subtitle}</p>}
      <p className="text-sm text-muted-foreground">
        Swiggy order {order.order_id}. This order is with Swiggy, so it does not appear in your MallT orders and has no pickup
        code. For help or to cancel, use the Swiggy app.
      </p>
      <div className="flex flex-wrap gap-2">
        <a href={order.track_url} target="_blank" rel="noreferrer" className={QUIET}>
          Track on Swiggy <ExternalLink className="size-4" aria-hidden="true" />
        </a>
        <button type="button" className={QUIET} onClick={onDone}>
          Order something else
        </button>
      </div>
    </section>
  );
}
