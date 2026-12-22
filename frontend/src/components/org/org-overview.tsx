"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, Building2, ExternalLink, MapPin } from "lucide-react";
import { useState } from "react";
import { DashSkeleton, EmptyState, PageHeader, Panel, Pill, Segmented } from "@/components/dash";
import { RankList, SalesByHour, SalesTiles } from "@/components/reports/sales-board";
import { useSales } from "@/components/reports/use-sales";
import { mallsListMalls, orgsGetOrg, storesListStores } from "@/lib/api";
import { unwrap } from "@/lib/api-error";
import { useStaffSession } from "@/lib/auth/staff-session";
import { useFeatures } from "@/lib/features";
import { formatPaise } from "@/lib/money";
import { openingPeriod, PERIODS, type Period } from "@/lib/reports";

/** The organization's front page: every mall's sales added together, the busiest stores, and a
 * card per mall. */
export function OrgOverview() {
  const { orgId } = useParams<{ orgId: string }>();
  const { me, can } = useStaffSession();
  const features = useFeatures();
  const [period, setPeriod] = useState<Period>(openingPeriod);
  const org = useQuery({ queryKey: ["org", orgId], queryFn: async () => unwrap(await orgsGetOrg({ path: { org_id: orgId } })) });
  const malls = useQuery({ queryKey: ["malls", orgId], queryFn: async () => unwrap(await mallsListMalls({ path: { org_id: orgId } })) });
  const scope = { type: "organization", organization_id: orgId, mall_id: null, store_id: null } as const;
  const list = malls.data ?? [];
  const canReport = can("store.report.read", scope) && features.on("sales_reports") && list.length > 0;
  const sales = useSales(list.map((m) => ({ kind: "mall", mallId: m.id })), period, canReport);

  if (org.isLoading || malls.isLoading) return <DashSkeleton />;
  if (!org.data) return <p className="text-destructive">Organization not found.</p>;
  const o = org.data;

  return (
    <section className="space-y-5 sm:space-y-6">
      <PageHeader
        hero
        eyebrow={me ? `Welcome back, ${me.display_name}` : "Welcome back"}
        title={o.name}
        description={
          <span className="mt-1 flex items-center gap-2">
            <Pill tone="hero">{o.status === "active" ? "Active" : "Suspended"}</Pill>
            {`${list.length} mall${list.length === 1 ? "" : "s"}`}
          </span>
        }
      />
      {o.status !== "active" && (
        <p className="rounded-2xl bg-destructive/10 p-4 text-sm font-medium">
          This organization is suspended. You can look around, but nothing can be changed until the platform reactivates it.
        </p>
      )}

      {canReport && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold">All malls together</h2>
            <Segmented label="Period" value={period} onChange={setPeriod} options={PERIODS.map((p) => ({ value: p.key, label: p.label }))} />
          </div>
          <SalesTiles sales={sales} period={period} receiveLabel="Stores receive" />
          <div className="grid gap-5 sm:gap-6 xl:grid-cols-3">
            <SalesByHour sales={sales} className="xl:col-span-2" />
            <Panel title="Top stores" description="By sales in this period.">
              <RankList
                empty={sales.ready ? "No sales in this period yet." : "Loading…"}
                rows={sales.stores.slice(0, 6).map((s) => ({
                  key: s.store_id,
                  name: s.store_name,
                  note: `${s.totals.orders} order${s.totals.orders === 1 ? "" : "s"}`,
                  value: formatPaise(s.totals.gross_paise),
                  weight: s.totals.gross_paise,
                }))}
              />
            </Panel>
          </div>
        </>
      )}

      <div className="space-y-4">
        <h2 className="font-display text-xl font-semibold">Your malls</h2>
        {list.length === 0 ? (
          <EmptyState icon={Building2} title="No malls yet">
            Add your first one from the sidebar, then give each restaurant its own store.
          </EmptyState>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {list.map((m) => (
              <MallCard key={m.id} orgId={orgId} mall={m} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function MallCard({ orgId, mall }: { orgId: string; mall: { id: string; name: string; slug: string; city: string | null; status: string } }) {
  const stores = useQuery({ queryKey: ["stores", mall.id], queryFn: async () => unwrap(await storesListStores({ path: { mall_id: mall.id } })) });
  const active = stores.data?.filter((s) => s.status === "active").length;
  return (
    <article className="surface relative flex flex-col rounded-3xl p-5">
      <div className="flex items-start gap-3.5">
        <span className="well flex size-12 shrink-0 items-center justify-center rounded-full">
          <Building2 className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display truncate text-lg font-semibold">{mall.name}</h3>
          <p className="flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-3.5" aria-hidden />
            {mall.city ?? "No city yet"}
          </p>
        </div>
        <Pill tone={mall.status === "active" ? "good" : "bad"}>{mall.status === "active" ? "Open" : "Suspended"}</Pill>
      </div>
      <p className="mt-5 text-sm text-muted-foreground">
        <span className="font-display text-2xl font-bold text-foreground">{stores.data ? active : "…"}</span>
        {stores.data ? ` of ${stores.data.length} ${stores.data.length === 1 ? "store" : "stores"} active` : ""}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href={`/org/${orgId}/malls/${mall.id}`} className="bg-action btn-motion flex h-10 items-center gap-2 rounded-full px-5 text-sm font-semibold text-primary-foreground">
          Manage
          <ArrowRight className="size-4" aria-hidden />
        </Link>
        <Link href={`/m/${mall.slug}`} prefetch={false} target="_blank" className="btn-quiet btn-motion flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold">
          <ExternalLink className="size-4" aria-hidden />
          Customer page
        </Link>
      </div>
    </article>
  );
}
