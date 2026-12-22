"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, BarChart3, Clock, Printer, Settings, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { DashSkeleton, PageHeader, Panel, Pill, Segmented } from "@/components/dash";
import { RankList, SalesByHour, SalesTiles } from "@/components/reports/sales-board";
import { useSales } from "@/components/reports/use-sales";
import { catalogGetSettings, storeOrdersListStoreOrders, storesGetStore, type StoreOrderOut } from "@/lib/api";
import { unwrap } from "@/lib/api-error";
import { useStaffSession } from "@/lib/auth/staff-session";
import { useFeatures } from "@/lib/features";
import { STORE_STATUS } from "@/lib/order-status";
import { hourInIndia, openingPeriod, PERIODS, type Period } from "@/lib/reports";
import { cn } from "@/lib/utils";

/** The store's front page, as on the brand board: a greeting, the numbers against the period
 * before, orders by hour, what is happening in the kitchen now, and what sells. */
export function StoreHome() {
  const { storeId } = useParams<{ storeId: string }>();
  const { can } = useStaffSession();
  const features = useFeatures();
  const [period, setPeriod] = useState<Period>(openingPeriod);
  const store = useQuery({ queryKey: ["store", storeId], queryFn: async () => unwrap(await storesGetStore({ path: { store_id: storeId } })) });
  const s = store.data;
  const scope = s ? ({ type: "store", organization_id: s.organization_id, mall_id: s.mall_id, store_id: s.id } as const) : undefined;
  const canOrders = !!scope && can("store.order.read", scope);
  const canMenu = !!scope && can("store.product.read", scope);
  const canReport = !!scope && can("store.report.read", scope) && features.on("sales_reports");

  // Same key as the orders board, so the two share one cache and one live refresh.
  const orders = useQuery({
    queryKey: ["store-orders", storeId],
    queryFn: async () => unwrap(await storeOrdersListStoreOrders({ path: { store_id: storeId }, query: { view: "active" } })),
    enabled: canOrders,
    refetchInterval: 20_000,
  });
  const settings = useQuery({
    queryKey: ["settings", storeId],
    queryFn: async () => unwrap(await catalogGetSettings({ path: { store_id: storeId } })),
    enabled: canMenu,
  });
  const sales = useSales([{ kind: "store", storeId }], period, canReport);

  if (store.isLoading) return <DashSkeleton />;
  if (!s || !scope) return <p className="text-destructive">Store not found.</p>;

  const base = `/store/${storeId}`;
  const taking = s.status === "active" && settings.data?.accepting_orders !== false;

  // Link names here must not contain a sidebar label ("Orders", "Menu", ...): the sidebar links
  // are found by name, and a second match would be ambiguous.
  const shortcuts: { href: string; label: string; hint: string; icon: LucideIcon; show: boolean }[] = [
    { href: `${base}/menu`, label: "Edit dishes", hint: "Prices, photos, sold out", icon: UtensilsCrossed, show: canMenu },
    { href: `${base}/reports`, label: "See sales", hint: "Best sellers, GST, invoices", icon: BarChart3, show: canReport },
    { href: `${base}/printers`, label: "Printing setup", hint: "Kitchen tickets and bills", icon: Printer, show: can("store.printer.manage", scope) },
    { href: `${base}/settings`, label: "Hours and GST", hint: "Prep time, cuisine, tax", icon: Settings, show: canMenu },
  ];

  return (
    <section className="space-y-5 sm:space-y-6">
      <PageHeader
        hero
        eyebrow={greeting()}
        title={s.name}
        description={
          <span className="mt-1 inline-flex items-center gap-2 font-medium">
            <span aria-hidden className={cn("size-2 rounded-full", taking ? "bg-status-ready-fill" : "bg-destructive")} />
            {s.status !== "active" ? "Suspended" : taking ? "Taking orders" : "Not taking orders right now"}
          </span>
        }
        actions={
          canOrders && (
            <Link
              href={`${base}/orders`}
              className="bg-action btn-motion inline-flex h-12 items-center gap-2 rounded-full px-6 text-sm font-semibold text-primary-foreground"
            >
              Go to the live board
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          )
        }
      />
      {s.status !== "active" && (
        <p className="rounded-2xl bg-destructive/10 p-4 text-sm font-medium">This store is suspended and hidden from customers.</p>
      )}

      {canReport && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold">How it is going</h2>
          <Segmented label="Period" value={period} onChange={setPeriod} options={PERIODS.map((p) => ({ value: p.key, label: p.label }))} />
        </div>
      )}
      {canReport && <SalesTiles sales={sales} period={period} />}

      <div className={cn("grid gap-5 sm:gap-6", canReport && "xl:grid-cols-3")}>
        {canReport && <SalesByHour sales={sales} className="xl:col-span-2" />}
        {canOrders && <Kitchen orders={orders.data?.items ?? []} loading={orders.isLoading} href={`${base}/orders`} />}
      </div>

      <div className={cn("grid gap-5 sm:gap-6", canReport && "xl:grid-cols-3")}>
        {canReport && (
          <Panel title="Best sellers" description="By how many were sold in this period." className="xl:col-span-2">
            <RankList
              empty={sales.ready ? "Nothing sold in this period yet." : "Loading…"}
              rows={sales.bestSellers.slice(0, 5).map((b) => ({
                key: `${b.name}:${b.variant_name}`,
                name: b.name,
                note: b.variant_name && b.variant_name !== "Regular" ? b.variant_name : undefined,
                value: b.quantity,
                weight: b.quantity,
              }))}
            />
          </Panel>
        )}
        <ul className={cn("grid grid-cols-2 gap-3 sm:gap-4", !canReport && "lg:grid-cols-4")}>
          {shortcuts
            .filter((x) => x.show)
            .map((x) => (
              <li key={x.href}>
                <Link href={x.href} className="surface lift flex h-full min-h-32 flex-col rounded-3xl p-4">
                  <span className="well flex size-10 items-center justify-center rounded-full">
                    <x.icon className="size-[1.125rem]" aria-hidden />
                  </span>
                  <span className="mt-auto pt-3 text-sm font-semibold">{x.label}</span>
                  <span className="text-xs text-muted-foreground">{x.hint}</span>
                </Link>
              </li>
            ))}
        </ul>
      </div>
    </section>
  );
}

const STAGES = [
  { label: "New", statuses: ["paid"], fill: "bg-status-new-fill" },
  { label: "Cooking", statuses: ["accepted", "preparing"], fill: "bg-status-preparing-fill" },
  { label: "Ready", statuses: ["ready"], fill: "bg-status-ready-fill" },
];
const TONE: Record<string, "new" | "accepted" | "preparing" | "ready"> = { paid: "new", accepted: "accepted", preparing: "preparing", ready: "ready" };

/** Right now: how many orders are at each step, and the ones that have waited longest. */
function Kitchen({ orders, loading, href }: { orders: StoreOrderOut[]; loading: boolean; href: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const waiting = [...orders].sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, 4);
  return (
    <Panel title="Right now" description={loading ? "Loading…" : orders.length ? "The longest wait is first." : "No open orders. New ones ring here."}>
      <ul className="grid grid-cols-3 gap-2">
        {STAGES.map((stage) => (
          <li key={stage.label} className="overflow-hidden rounded-2xl bg-muted/70 text-center">
            <span className={cn("block h-1", stage.fill)} aria-hidden />
            <span className="font-display block pt-3 text-3xl leading-none font-bold">{orders.filter((o) => stage.statuses.includes(o.status)).length}</span>
            <span className="block pt-1.5 pb-3 text-xs font-medium text-muted-foreground">{stage.label}</span>
          </li>
        ))}
      </ul>
      {waiting.length > 0 && (
        <ul className="mt-4 space-y-1">
          {waiting.map((o) => {
            const minutes = Math.max(0, Math.floor((now - new Date(o.created_at).getTime()) / 60_000));
            return (
              <li key={o.id}>
                <Link href={href} aria-label={`Ticket ${o.order_no}, open the live board`} className="flex min-h-11 items-center gap-3 rounded-2xl px-2 hover:bg-accent">
                  <span className="num w-10 text-base font-semibold">#{o.order_no}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{o.lines.map((l) => `${l.quantity}× ${l.name}`).join(", ")}</span>
                  <span className="num flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                    <Clock className="size-3" aria-hidden />
                    {minutes < 1 ? "now" : `${minutes} min`}
                  </span>
                  <Pill tone={TONE[o.status] ?? "neutral"}>{STORE_STATUS[o.status].replace(" for pickup", "")}</Pill>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function greeting() {
  const h = hourInIndia();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
