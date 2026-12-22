"use client";

import { IndianRupee, Receipt, ShoppingBag, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyState, Panel, StatTile } from "@/components/dash";
import { HourChart } from "@/components/reports/hour-chart";
import type { useSales } from "@/components/reports/use-sales";
import { formatPaise } from "@/lib/money";
import { businessHours, peakHour, PERIODS, type Period } from "@/lib/reports";

type Sales = ReturnType<typeof useSales>;

/** The four numbers at the top of a dashboard, each against the period before. */
export function SalesTiles({ sales, period, receiveLabel = "You receive" }: { sales: Sales; period: Period; receiveLabel?: string }) {
  const { before } = PERIODS.find((p) => p.key === period)!;
  const compared = (change: number | null) => (change === null ? "Nothing earlier to compare with" : `${change < 0 ? "Less" : "More"} ${before}`);
  const value = (v: string) => (sales.ready ? v : "…");
  const same = (change: number | null) => (change === 0 ? "The same as before" : compared(change));
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <StatTile label="Paid orders" value={value(String(sales.orders))} change={sales.ready ? sales.change.orders : null} hint={sales.ready ? same(sales.change.orders) : undefined} icon={ShoppingBag} />
      <StatTile label="Sales" value={value(formatPaise(sales.grossPaise))} change={sales.ready ? sales.change.gross : null} hint={sales.ready ? same(sales.change.gross) : undefined} icon={IndianRupee} />
      <StatTile label="Average order" value={value(formatPaise(sales.averagePaise))} change={sales.ready ? sales.change.average : null} hint="What one customer spends" icon={Receipt} />
      <StatTile label={receiveLabel} value={value(formatPaise(sales.payoutPaise))} hint={`After the ${formatPaise(sales.feePaise)} payment fee`} icon={Wallet} tone="good" />
    </div>
  );
}

export function SalesByHour({ sales, className }: { sales: Sales; className?: string }) {
  const peak = peakHour(sales.hours);
  return (
    <Panel title="Orders by hour" description={peak ? `Busiest ${peak}` : "No orders in this period yet."} className={className}>
      <HourChart hours={businessHours(sales.hours)} tall />
    </Panel>
  );
}

/** A ranked list with a bar for each row's share of the top one. */
export function RankList({ rows, empty }: { rows: { key: string; name: ReactNode; note?: ReactNode; value: ReactNode; weight: number }[]; empty: string }) {
  if (rows.length === 0) return <EmptyState title={empty} />;
  const top = Math.max(1, ...rows.map((r) => r.weight));
  return (
    <ol className="space-y-4">
      {rows.map((r, i) => (
        <li key={r.key} className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5">
          <span className="well num row-span-2 flex size-7 items-center justify-center rounded-full text-xs font-semibold">{i + 1}</span>
          <span className="min-w-0 truncate text-sm font-medium">
            {r.name}
            {r.note && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{r.note}</span>}
          </span>
          <span className="num text-sm font-semibold">{r.value}</span>
          <span className="col-span-2 col-start-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <span className="bg-action block h-full rounded-full" style={{ width: `${Math.max(4, (r.weight / top) * 100)}%` }} />
          </span>
        </li>
      ))}
    </ol>
  );
}
