"use client";

import { useQueries, useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ClipboardList } from "lucide-react";
import { EmptyState, PageHeader, Pill, Segmented } from "@/components/dash";
import { mallsListMalls, storeOrdersListOrgOrders, storesListStores, type StoreOrderStatus } from "@/lib/api";
import { unwrap } from "@/lib/api-error";
import { formatPaise } from "@/lib/money";
import { STORE_STATUS } from "@/lib/order-status";

/** Read-only view of every store's orders in the organization (stores are managed from their own pages). */
export function OrgOrders() {
  const { orgId } = useParams<{ orgId: string }>();
  const [view, setView] = useState<"all" | "active" | "history">("active");
  const orders = useQuery({
    queryKey: ["org-orders", orgId, view],
    queryFn: async () => unwrap(await storeOrdersListOrgOrders({ path: { org_id: orgId }, query: { view, limit: 100 } })),
    refetchInterval: 20_000,
  });
  const items = orders.data?.items ?? [];
  const malls = useQuery({ queryKey: ["malls", orgId], queryFn: async () => unwrap(await mallsListMalls({ path: { org_id: orgId } })) });
  const stores = useQueries({
    queries: (malls.data ?? []).map((m) => ({ queryKey: ["stores", m.id], queryFn: async () => unwrap(await storesListStores({ path: { mall_id: m.id } })) })),
  });
  const storeName = new Map(stores.flatMap((q) => q.data ?? []).map((s) => [s.id, s.name]));
  return (
    <section className="space-y-6">
      <PageHeader
        title="Orders"
        description="Every store's orders. Stores accept and hand over from their own pages."
        actions={<Segmented label="Show" value={view} onChange={setView} options={[{ value: "active", label: "Open now" }, { value: "history", label: "Finished" }, { value: "all", label: "All" }]} />}
      />
      {orders.isLoading && <p className="text-muted-foreground">Loading…</p>}
      {orders.isError && <p className="text-destructive">Could not load the orders.</p>}
      {orders.isSuccess && items.length === 0 && <EmptyState icon={ClipboardList} title={view === "active" ? "No open orders right now" : "No orders yet"}>This page refreshes by itself.</EmptyState>}
      {items.length > 0 && (
        <ul className="surface divide-y divide-card-edge rounded-3xl px-2">
          {items.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-4 text-sm">
              <span className="num w-14 text-base font-semibold">#{o.order_no}</span>
              <span className="min-w-0 flex-1 basis-56">
                <span className="block font-medium">{o.lines.map((l) => `${l.quantity}× ${l.name}`).join(", ")}</span>
                <span className="text-xs text-muted-foreground">
                  {storeName.get(o.store_id) ? `${storeName.get(o.store_id)} · ` : ""}
                  {new Date(o.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                </span>
              </span>
              <Pill tone={TONE[o.status] ?? "neutral"}>{STORE_STATUS[o.status]}</Pill>
              <span className="num w-24 text-right font-semibold">{formatPaise(o.total_paise)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const TONE: Partial<Record<StoreOrderStatus, "new" | "accepted" | "preparing" | "ready" | "bad">> = {
  paid: "new", accepted: "accepted", preparing: "preparing", ready: "ready", rejected: "bad", expired: "bad", cancelled: "bad", payment_failed: "bad",
};
