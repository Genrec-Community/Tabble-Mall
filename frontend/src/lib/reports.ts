/** Pure helpers for the sales reports pages. Money stays in integer paise until display. */
import type { HourOut, InvoiceOut } from "@/lib/api";

/** Today's date (YYYY-MM-DD) in India, where every MallT store is for now. */
export function todayInIndia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}

/** The busiest hour by orders, as "1 PM–2 PM", or null when there were no orders. */
export function peakHour(hours: HourOut[]): string | null {
  const best = hours.reduce<HourOut | null>((a, h) => (h.orders > 0 && (!a || h.orders > a.orders) ? h : a), null);
  return best ? `${hourLabel(best.hour)}–${hourLabel((best.hour + 1) % 24)}` : null;
}

export function hourLabel(hour: number): string {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h} ${hour < 12 ? "AM" : "PM"}`;
}

/** `iso` (YYYY-MM-DD) moved by whole days. */
export function shiftDay(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The hours worth drawing: 9 AM to 9 PM, stretched to any hour that had an order. */
export function businessHours(hours: HourOut[]): HourOut[] {
  const busy = hours.filter((h) => h.orders > 0).map((h) => h.hour);
  return hours.filter((h) => h.hour >= Math.min(9, ...busy) && h.hour <= Math.max(21, ...busy));
}

/** The hour it is now in India (0-23). */
export function hourInIndia(now: Date = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(now));
}

export type Period = "today" | "week" | "month";
export const PERIODS: { key: Period; label: string; days: number; before: string }[] = [
  { key: "today", label: "Today", days: 1, before: "than yesterday by this time" },
  { key: "week", label: "7 days", days: 7, before: "than the 7 days before" },
  { key: "month", label: "30 days", days: 30, before: "than the 30 days before" },
];

/** Before lunch there is little to see for today, so a dashboard opens on the week instead. */
export function openingPeriod(): Period {
  return hourInIndia() < 11 ? "week" : "today";
}

/** The dates of a period and of the equally long one just before it. */
export function periodDates(period: Period, today: string) {
  const { days } = PERIODS.find((p) => p.key === period)!;
  const start = shiftDay(today, 1 - days);
  return { now: { start, end: today }, before: { start: shiftDay(start, -days), end: shiftDay(start, -1) } };
}

/** Orders and sales so far: whole days, or only the hours up to `untilHour` (to compare a day that
 * is still running with the same part of the day before). */
export function salesUntil(hours: HourOut[], untilHour?: number): { orders: number; gross_paise: number } {
  return hours
    .filter((h) => untilHour === undefined || h.hour <= untilHour)
    .reduce((sum, h) => ({ orders: sum.orders + h.orders, gross_paise: sum.gross_paise + h.gross_paise }), { orders: 0, gross_paise: 0 });
}

/** Change in whole percent, or null when there is nothing to compare with. */
export function changePercent(now: number, before: number): number | null {
  return before > 0 ? Math.round(((now - before) / before) * 100) : null;
}

/** Several malls' hours added up, hour by hour. */
export function addHours(lists: HourOut[][]): HourOut[] {
  const byHour = new Map<number, HourOut>();
  for (const h of lists.flat()) {
    const had = byHour.get(h.hour);
    byHour.set(h.hour, { hour: h.hour, orders: h.orders + (had?.orders ?? 0), gross_paise: h.gross_paise + (had?.gross_paise ?? 0) });
  }
  return [...byHour.values()].sort((a, b) => a.hour - b.hour);
}

const rupees = (paise: number) => (paise / 100).toFixed(2);
const cell = (value: string | number | null) => {
  const text = value === null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** One CSV row per invoice line, in the columns an accountant files GST with (amounts in ₹). */
export function invoicesCsv(invoices: InvoiceOut[]): string {
  const header = ["Invoice no", "Date", "Store GSTIN", "Customer", "SAC", "Item", "Qty", "GST %", "Taxable value", "CGST", "SGST", "Total"];
  const rows = invoices.flatMap((inv) =>
    inv.lines.map((l) => [
      inv.invoice_no,
      inv.date,
      inv.store_gstin,
      inv.customer_name,
      inv.sac,
      l.variant_name ? `${l.name} (${l.variant_name})` : l.name,
      l.quantity,
      (l.tax_bps / 100).toString(),
      rupees(l.taxable_paise),
      rupees(l.cgst_paise),
      rupees(l.sgst_paise),
      rupees(l.total_paise),
    ]),
  );
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\n") + "\n";
}
