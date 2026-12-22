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
import { businessHours, invoicesCsv, peakHour, shiftDay, todayInIndia } from "@/lib/reports";
import { HourChart } from "@/components/reports/hour-chart";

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
      <div className="flex flex-wrap items-end gap-3 surface rounded-2xl p-3 print:hidden">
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

const RANGES: { label: string; range: (today: string) => [string, string] }[] = [
  { label: "Today", range: (t) => [t, t] },
  { label: "Yesterday", range: (t) => [shiftDay(t, -1), shiftDay(t, -1)] },
  { label: "Last 7 days", range: (t) => [shiftDay(t, -6), t] },
  { label: "Last 30 days", range: (t) => [shiftDay(t, -29), t] },
];

function ReportBody({ report, mall }: { report: SalesReportOut; mall: boolean }) {
  const t = report.totals;
  const shown = businessHours(report.hours);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile icon={IndianRupee} label="Sales" value={formatPaise(t.gross_paise)} hint="What customers paid, GST included" />
        <StatTile icon={ShoppingBag} label="Orders" value={String(t.orders)} hint={`${t.items} items · average ${formatPaise(t.average_order_paise)}`} />
        <StatTile icon={Wallet} tone="good" label={mall ? "Stores receive" : "You receive"} value={formatPaise(t.payout_paise)} hint={`After the ${formatPaise(t.gateway_fee_paise)} payment fee`} />
        <StatTile icon={Clock} label="Busiest hour" value={peakHour(report.hours) ?? "—"} hint={t.cancelled_orders ? `${t.cancelled_orders} cancelled (${formatPaise(t.cancelled_paise)})` : "No cancellations"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Best sellers" bodyClassName="overflow-hidden rounded-b-3xl pt-4">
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
        <Panel title="Stores" bodyClassName="overflow-hidden rounded-b-3xl pt-4">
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
        <Panel title="GST summary" bodyClassName="overflow-hidden rounded-b-3xl pt-4">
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
          <Panel title="By day" bodyClassName="overflow-hidden rounded-b-3xl pt-4">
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
