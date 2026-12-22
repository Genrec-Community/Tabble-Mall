"use client";

import { useQueries } from "@tanstack/react-query";
import { storeOrdersMallSalesReport, storeOrdersStoreSalesReport, type SalesReportOut } from "@/lib/api";
import { unwrap } from "@/lib/api-error";
import { addHours, changePercent, hourInIndia, periodDates, salesUntil, todayInIndia, type Period } from "@/lib/reports";

export type SalesTarget = { kind: "store"; storeId: string } | { kind: "mall"; mallId: string };

/**
 * Sales for a dashboard: one store, or several malls added together, for a period and the equally
 * long one before it. "Today" is compared with yesterday up to the same hour, so a quiet morning
 * is not shown as a crash.
 */
export function useSales(targets: SalesTarget[], period: Period, enabled = true) {
  const dates = periodDates(period, todayInIndia());
  const wanted = targets.flatMap((target) => [
    { target, ...dates.now },
    { target, ...dates.before },
  ]);
  const results = useQueries({
    queries: wanted.map(({ target, start, end }) => ({
      // The same key as the Sales report page, so the two share a cache.
      queryKey: ["sales-report", target, start, end],
      queryFn: async () =>
        unwrap(
          target.kind === "store"
            ? await storeOrdersStoreSalesReport({ path: { store_id: target.storeId }, query: { start, end } })
            : await storeOrdersMallSalesReport({ path: { mall_id: target.mallId }, query: { start, end } }),
        ),
      enabled,
      retry: false,
      refetchInterval: 60_000,
    })),
  });
  const pick = (offset: 0 | 1) => results.filter((_, i) => i % 2 === offset).flatMap((r) => (r.data ? [r.data] : []));
  const reports: SalesReportOut[] = pick(0);
  const earlier: SalesReportOut[] = pick(1);
  const ready = targets.length > 0 && results.every((r) => r.data);
  const upTo = period === "today" ? hourInIndia() : undefined;
  const hours = addHours(reports.map((r) => r.hours));
  const now = salesUntil(hours);
  const before = salesUntil(addHours(earlier.map((r) => r.hours)), upTo);
  const average = (s: { orders: number; gross_paise: number }) => (s.orders ? Math.round(s.gross_paise / s.orders) : 0);
  return {
    ready,
    failed: results.some((r) => r.isError),
    reports,
    hours,
    orders: now.orders,
    grossPaise: now.gross_paise,
    averagePaise: average(now),
    payoutPaise: reports.reduce((sum, r) => sum + r.totals.payout_paise, 0),
    feePaise: reports.reduce((sum, r) => sum + r.totals.gateway_fee_paise, 0),
    bestSellers: reports.flatMap((r) => r.best_sellers).sort((a, b) => b.quantity - a.quantity),
    stores: reports.flatMap((r) => r.stores).sort((a, b) => b.totals.gross_paise - a.totals.gross_paise),
    change: {
      orders: changePercent(now.orders, before.orders),
      gross: changePercent(now.gross_paise, before.gross_paise),
      average: changePercent(average(now), average(before)),
    },
  };
}
