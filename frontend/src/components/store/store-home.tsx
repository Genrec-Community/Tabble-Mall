"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  ChefHat,
  ClipboardList,
  IndianRupee,
  PackageCheck,
  Printer,
  Settings,
  UtensilsCrossed,
} from "lucide-react";
import type { ComponentType } from "react";
import { PageHeader, Panel, Pill, StatTile } from "@/components/dash";
import { StoreProfileForm } from "@/components/store/store-profile-form";
import {
  storeOrdersListStoreOrders,
  storeOrdersStoreSalesReport,
  storesGetStore,
} from "@/lib/api";
import { unwrap } from "@/lib/api-error";
import { useStaffSession } from "@/lib/auth/staff-session";
import { useFeatures } from "@/lib/features";
import { formatPaise } from "@/lib/money";
import { peakHour, todayInIndia } from "@/lib/reports";

/** The store's "today" page: live order counts, today's takings, shortcuts and the profile. */
export function StoreHome() {
  const { storeId } = useParams<{ storeId: string }>();
  const { can } = useStaffSession();
  const features = useFeatures();
  const queryClient = useQueryClient();
  const store = useQuery({ queryKey: ["store", storeId], queryFn: async () => unwrap(await storesGetStore({ path: { store_id: storeId } })) });
  const s = store.data;
  const scope = s ? ({ type: "store", organization_id: s.organization_id, mall_id: s.mall_id, store_id: s.id } as const) : undefined;
  const canOrders = !!scope && can("store.order.read", scope);
  const canReport = !!scope && can("store.report.read", scope) && features.on("sales_reports");

  // Same key as the orders board, so the two share one cache and one live refresh.
  const orders = useQuery({
    queryKey: ["store-orders", storeId],
    queryFn: async () => unwrap(await storeOrdersListStoreOrders({ path: { store_id: storeId }, query: { view: "active" } })),
    enabled: canOrders,
    refetchInterval: 20_000,
  });
  const today = todayInIndia();
  const report = useQuery({
    queryKey: ["sales-report", { kind: "store", storeId }, today, today],
    queryFn: async () => unwrap(await storeOrdersStoreSalesReport({ path: { store_id: storeId }, query: { start: today, end: today } })),
    enabled: canReport,
    retry: false,
  });

  if (store.isLoading) return <p className="text-muted-foreground">Loading…</p>;
  if (!s || !scope) return <p className="text-destructive">Store not found.</p>;

  const active = orders.data?.items ?? [];
  const count = (...st: string[]) => active.filter((o) => st.includes(o.status)).length;
  const fresh = count("paid");
  const kitchen = count("accepted", "preparing");
  const ready = count("ready");
  const t = report.data?.totals;
  const base = `/store/${storeId}`;

  // Link names here must not contain a sidebar label ("Orders", "Menu", ...): the sidebar links
  // are found by name, and a second match would be ambiguous.
  const shortcuts: { href: string; label: string; hint: string; icon: ComponentType<{ className?: string }>; show: boolean }[] = [
    { href: `${base}/orders`, label: "Live board", hint: "Accept, cook and hand over", icon: ClipboardList, show: canOrders },
    { href: `${base}/menu`, label: "Edit dishes", hint: "Prices, photos, sold out", icon: UtensilsCrossed, show: can("store.product.read", scope) },
    { href: `${base}/reports`, label: "See sales", hint: "Best sellers, GST, invoices", icon: BarChart3, show: canReport },
    { href: `${base}/printers`, label: "Printing setup", hint: "Kitchen tickets and bills", icon: Printer, show: can("store.printer.manage", scope) },
    { href: `${base}/settings`, label: "Hours and GST", hint: "Prep time, cuisine, tax", icon: Settings, show: can("store.product.read", scope) },
  ];

  return (
    <section className="space-y-6">
      <PageHeader
        hero
        eyebrow={`${greeting()} · here is today`}
        title={s.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Pill tone="hero">{s.status === "active" ? "Taking orders" : "Suspended"}</Pill>
          </span>
        }
        actions={
          canOrders && (
            <Link
              href={`${base}/orders`}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-card px-5 text-sm font-semibold text-foreground shadow-md transition-transform duration-200 hover:-translate-y-0.5 active:scale-[0.98]"
            >
              Go to the live board
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          )
        }
      />
      {s.status !== "active" && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">This store is suspended and hidden from customers.</p>
      )}

      {(canOrders || canReport) && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {canOrders && (
            <>
              <StatTile label="New orders" value={fresh} hint={fresh ? "Waiting for you to accept" : "All caught up"} icon={ClipboardList} tone={fresh ? "attention" : "default"} />
              <StatTile label="In the kitchen" value={kitchen} hint="Accepted or being made" icon={ChefHat} />
              <StatTile label="Ready for pickup" value={ready} hint="Waiting for customers" icon={PackageCheck} tone={ready ? "good" : "default"} />
            </>
          )}
          {canReport && (
            <StatTile
              label="Sales today"
              value={t ? formatPaise(t.gross_paise) : "…"}
              hint={t ? `${t.orders} order${t.orders === 1 ? "" : "s"}${peakHour(report.data!.hours) ? ` · busiest ${peakHour(report.data!.hours)}` : ""}` : undefined}
              icon={IndianRupee}
            />
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <Panel title="Shortcuts" className="lg:col-span-2" bodyClassName="p-2">
          <ul>
            {shortcuts
              .filter((x) => x.show)
              .map((x) => (
                <li key={x.href}>
                  <Link href={x.href} className="group flex items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-accent">
                    <span className="flex size-9 items-center justify-center rounded-lg bg-secondary text-muted-foreground group-hover:bg-card">
                      <x.icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{x.label}</span>
                      <span className="block text-xs text-muted-foreground">{x.hint}</span>
                    </span>
                    <ArrowRight className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                  </Link>
                </li>
              ))}
          </ul>
        </Panel>
        <Panel title="Store profile" description="What customers read on your store page." className="lg:col-span-3">
          <StoreProfileForm
            key={`${s.name}-${s.description}`}
            store={s}
            canEditProfile={can("store.profile.update", scope)}
            canRename={can("org.store.manage", scope)}
            onSaved={(updated) => queryClient.setQueryData(["store", storeId], updated)}
          />
        </Panel>
      </div>
    </section>
  );
}

function greeting(now = new Date()) {
  const h = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(now));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
