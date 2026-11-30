"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Clock, Download, IndianRupee, Printer, ShoppingBag, Wallet } from "lucide-react";
import { PageHeader, Panel, StatTile } from "@/components/dash";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  storeOrdersMallSalesReport,
  storeOrdersStoreInvoices,
  storeOrdersStoreSalesReport,
  type SalesReportOut,
} from "@/lib/api";
import { ApiError, unwrap } from "@/lib/api-error";
import { formatPaise } from "@/lib/money";
import { hourLabel, invoicesCsv, peakHour, todayInIndia } from "@/lib/reports";

type Target = { kind: "store"; storeId: string } | { kind: "mall"; mallId: string };

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

/** Sales report for one store or a whole mall: totals, best sellers, peak hours and GST. */
export function SalesReport({ target }: { target: Target }) {
  const today = todayInIndia();
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const query = { start, end };
  const report = useQuery({
    queryKey: ["sales-report", target, start, end],
    queryFn: async () =>
      unwrap(
        target.kind === "store"
          ? await storeOrdersStoreSalesReport({ path: { store_id: target.storeId }, query })
          : await storeOrdersMallSalesReport({ path: { mall_id: target.mallId }, query }),
      ),
    retry: false,
  });

  async function exportInvoices() {
    if (target.kind !== "store") return;
    const invoices = unwrap(await storeOrdersStoreInvoices({ path: { store_id: target.storeId }, query }));
    download(`gst-invoices-${start}${end !== start ? `-to-${end}` : ""}.csv`, invoicesCsv(invoices));
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title={<>Sales report{report.data ? <span className="text-muted-foreground"> · {report.data.name}</span> : null}</>}
        description="Paid orders only. Amounts include GST; payouts are after the 0.5% payment fee."
        actions={
          <>
            {target.kind === "store" && <Button variant="outline" className="bg-card" onClick={() => void exportInvoices()}><Download aria-hidden />Download GST invoices (CSV)</Button>}
            <Button variant="outline" className="bg-card" onClick={() => window.print()}><Printer aria-hidden />Print</Button>
          </>
        }
      />
      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3 shadow-sm print:hidden">
        <div className="grid gap-1">
          <Label htmlFor="report-start" className="text-xs text-muted-foreground">From</Label>
          <Input id="report-start" type="date" value={start} max={today} onChange={(e) => { setStart(e.target.value); if (e.target.value > end) setEnd(e.target.value); }} />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="report-end" className="text-xs text-muted-foreground">To</Label>
          <Input id="report-end" type="date" value={end} min={start} max={today} onChange={(e) => setEnd(e.target.value)} />
        </div>
        <div className="flex gap-1">
          {RANGES.map((r) => {
            const [a, b] = r.range(today);
            const on = a === start && b === end;
            return (
              <Button key={r.label} variant={on ? "default" : "secondary"} size="sm" aria-pressed={on} onClick={() => { setStart(a); setEnd(b); }}>
                {r.label}
              </Button>
            );
          })}
        </div>
      </div>
      {report.isLoading && <p className="text-muted-foreground">Loading…</p>}
      {report.error && (
        <p className="text-destructive">{report.error instanceof ApiError ? (report.error.detail ?? report.error.title) : "Could not load the report."}</p>
      )}
      {report.data && <ReportBody report={report.data} mall={target.kind === "mall"} />}
    </section>
  );
}

function shiftDay(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const RANGES: { label: string; range: (today: string) => [string, string] }[] = [
  { label: "Today", range: (t) => [t, t] },
  { label: "Yesterday", range: (t) => [shiftDay(t, -1), shiftDay(t, -1)] },
  { label: "Last 7 days", range: (t) => [shiftDay(t, -6), t] },
  { label: "Last 30 days", range: (t) => [shiftDay(t, -29), t] },
];

/** Orders by hour as a bar chart: one series, the data blue, a hover/focus tooltip per bar. The
 * list of values stays available to screen readers (and in print) as a table. */
function HourChart({ hours }: { hours: SalesReportOut["hours"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...hours.map((h) => h.orders));
  const nice = max <= 4 ? 4 : Math.ceil(max / 4) * 4;
  const ticks = [0, nice / 2, nice];
  const W = 100 / hours.length;
  const active = hover === null ? null : hours[hover];
  return (
    <div>
      <div className="relative h-52" onMouseLeave={() => setHover(null)}>
        <div className="absolute top-2 right-0 bottom-7 left-0" aria-hidden>
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 flex translate-y-1/2 items-center gap-2" style={{ bottom: `${(t / nice) * 100}%` }}>
              <span className="num w-6 text-right text-[0.8125rem] text-muted-foreground">{t}</span>
              <span className={`h-px flex-1 ${t === 0 ? "bg-input" : "bg-border"}`} />
            </div>
          ))}
        </div>
        <div className="absolute top-2 right-0 bottom-7 left-8 flex items-end">
          {hours.map((h, i) => (
            <button
              key={h.hour}
              type="button"
              className="group relative flex h-full items-end justify-center outline-none"
              style={{ width: `${W}%` }}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-label={`${hourLabel(h.hour)}: ${h.orders} order${h.orders === 1 ? "" : "s"}`}
            >
              <span
                className={`w-[70%] max-w-7 rounded-t-[4px] bg-chart-bar transition-opacity ${hover !== null && hover !== i ? "opacity-40" : ""} group-focus-visible:ring-2 group-focus-visible:ring-ring`}
                style={{ height: `${(h.orders / nice) * 100}%`, minHeight: h.orders ? 3 : 0 }}
              />
            </button>
          ))}
        </div>
        <div className="absolute right-0 bottom-0 left-8 flex" aria-hidden>
          {hours.map((h, i) => (
            <span key={h.hour} className="num text-center text-[0.8125rem] text-muted-foreground" style={{ width: `${W}%` }}>
              {i % 2 === 0 ? hourLabel(h.hour).replace(" ", "").toLowerCase() : ""}
            </span>
          ))}
        </div>
        {active && hover !== null && (
          <div
            className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md"
            style={{ left: `calc(2rem + (100% - 2rem) * ${(hover + 0.5) / hours.length})`, top: `calc(${(1 - active.orders / nice) * 100}% * 0.8 - 2.5rem)` }}
          >
            <p className="font-semibold">{hourLabel(active.hour)}–{hourLabel((active.hour + 1) % 24)}</p>
            <p className="num text-muted-foreground">{active.orders} order{active.orders === 1 ? "" : "s"}</p>
          </div>
        )}
      </div>
      <table className="sr-only">
        <caption>Orders by hour</caption>
        <tbody>
          {hours.map((h) => (
            <tr key={h.hour}><th scope="row">{hourLabel(h.hour)}</th><td>{h.orders}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReportBody({ report, mall }: { report: SalesReportOut; mall: boolean }) {
  const t = report.totals;
  const open = report.hours.filter((h) => h.orders > 0);
  const firstHour = open.length ? open[0].hour : 9;
  const lastHour = open.length ? open[open.length - 1].hour : 21;
  const shown = report.hours.filter((h) => h.hour >= Math.min(firstHour, 9) && h.hour <= Math.max(lastHour, 21));
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile icon={IndianRupee} label="Sales" value={formatPaise(t.gross_paise)} hint="What customers paid, GST included" />
        <StatTile icon={ShoppingBag} label="Orders" value={String(t.orders)} hint={`${t.items} items · average ${formatPaise(t.average_order_paise)}`} />
        <StatTile icon={Wallet} tone="good" label={mall ? "Stores receive" : "You receive"} value={formatPaise(t.payout_paise)} hint={`After the ${formatPaise(t.gateway_fee_paise)} payment fee`} />
        <StatTile icon={Clock} label="Busiest hour" value={peakHour(report.hours) ?? "—"} hint={t.cancelled_orders ? `${t.cancelled_orders} cancelled (${formatPaise(t.cancelled_paise)})` : "No cancellations"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Best sellers" bodyClassName="p-0">
          <DataTable
            bare
            rows={report.best_sellers}
            rowKey={(b) => `${b.store_name}:${b.name}:${b.variant_name}`}
            empty="No sales in these days."
            columns={[
              { header: "Dish", cell: (b) => <span>{b.name}{b.variant_name && <span className="text-muted-foreground"> · {b.variant_name}</span>}{mall && <span className="block text-xs text-muted-foreground">{b.store_name}</span>}</span> },
              { header: "Sold", cell: (b) => b.quantity, className: "text-right" },
              { header: "Sales", cell: (b) => <span className="num">{formatPaise(b.gross_paise)}</span>, className: "text-right" },
            ]}
          />
        </Panel>
        <Panel title="Orders by hour" description={peakHour(report.hours) ? `Busiest ${peakHour(report.hours)}` : "No orders in these days yet."}>
          <HourChart hours={shown} />
        </Panel>
      </div>

      {mall && (
        <Panel title="Stores" bodyClassName="p-0">
          <DataTable
            bare
            rows={report.stores}
            rowKey={(s) => s.store_id}
            empty="No sales in these days."
            columns={[
              { header: "Store", cell: (s) => s.store_name },
              { header: "Orders", cell: (s) => s.totals.orders, className: "text-right" },
              { header: "Sales", cell: (s) => formatPaise(s.totals.gross_paise), className: "text-right" },
              { header: "GST", cell: (s) => formatPaise(s.totals.tax_paise), className: "text-right" },
              { header: "Store receives", cell: (s) => formatPaise(s.totals.payout_paise), className: "text-right" },
            ]}
          />
        </Panel>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="GST summary" bodyClassName="p-0">
          <DataTable
            bare
            rows={report.gst}
            rowKey={(g) => String(g.tax_bps)}
            empty="No GST to report."
            columns={[
              { header: "Rate", cell: (g) => `${g.tax_bps / 100}%` },
              { header: "Taxable value", cell: (g) => formatPaise(g.taxable_paise), className: "text-right" },
              { header: "CGST", cell: (g) => formatPaise(g.cgst_paise), className: "text-right" },
              { header: "SGST", cell: (g) => formatPaise(g.sgst_paise), className: "text-right" },
              { header: "Total", cell: (g) => formatPaise(g.gross_paise), className: "text-right" },
            ]}
          />
        </Panel>
        {report.days.length > 1 && (
          <Panel title="By day" bodyClassName="p-0">
            <DataTable
              bare
              rows={report.days}
              rowKey={(d) => d.date}
              columns={[
                { header: "Date", cell: (d) => d.date },
                { header: "Orders", cell: (d) => d.orders, className: "text-right" },
                { header: "Sales", cell: (d) => formatPaise(d.gross_paise), className: "text-right" },
              ]}
            />
          </Panel>
        )}
      </div>
    </div>
  );
}
