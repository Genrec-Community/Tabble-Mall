"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ReceiptText } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { LUX_PRIMARY, Skeleton } from "@/components/customer/lux";
import { StoreLogo } from "@/components/customer/store-logo";
import { Badge } from "@/components/ui/badge";
import { ordersListMyOrders } from "@/lib/api";
import { unwrap } from "@/lib/api-error";
import { useCustomerSession } from "@/lib/auth/customer-session";
import { useLiveOrders } from "@/lib/live";
import { lastMall } from "@/lib/customer/nav";
import { formatPaise } from "@/lib/money";
import { CUSTOMER_STATUS, OPEN } from "@/lib/order-status";
import { cn } from "@/lib/utils";

const noSubscribe = () => () => {};

export function OrdersList() {
  const router = useRouter();
  const { status } = useCustomerSession();
  const mall = useSyncExternalStore(noSubscribe, lastMall, () => null);
  const home = mall ? `/m/${mall}` : null;
  useEffect(() => {
    if (status === "anon")
      router.replace("/account/login?next=/account/orders");
  }, [status, router]);

  const orders = useQuery({
    queryKey: ["my-orders"],
    queryFn: async () => unwrap(await ordersListMyOrders({})),
    enabled: status === "authed",
  });
  useLiveOrders(
    "customer",
    status === "authed" ? { channel: "customer" } : null,
    () => void orders.refetch(),
  );

  if (status !== "authed" || orders.isLoading)
    return (
      <main
        role="status"
        aria-label="Loading your orders"
        className="mx-auto w-full max-w-2xl space-y-3 px-4 pt-8"
      >
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </main>
    );
  const items = orders.data?.items ?? [];
  return (
    <main className="mx-auto w-full max-w-3xl space-y-5 px-4 pt-5 pb-16 lg:pt-8">
      <h1 className="font-display text-3xl font-bold sm:text-4xl">My orders</h1>
      {items.length === 0 && (
        <div className="lux-card flex flex-col items-center gap-3 rounded-3xl px-6 py-12 text-center">
          <span className="flex size-14 items-center justify-center rounded-full well">
            <ReceiptText className="size-7" aria-hidden />
          </span>
          <p className="font-display text-xl font-semibold">No orders yet</p>
          <p className="max-w-xs text-sm text-muted-foreground">
            When you order, your pickup code and live progress show up here.
          </p>
          {home && (
            <Link href={home} className={cn(LUX_PRIMARY, "mt-1 inline-flex min-h-12 items-center px-6 text-sm")}>
              See the restaurants
            </Link>
          )}
        </div>
      )}
      <ul className="space-y-3">
        {items.map((o) => (
          <li key={o.id}>
            <Link href={`/account/orders/${o.id}`} className="lux-card lift flex flex-wrap items-center gap-x-4 gap-y-3 rounded-3xl p-4 sm:p-5">
              <span className="flex shrink-0 -space-x-5">
                {o.stores.slice(0, 3).map((s) => (
                  <StoreLogo key={s.id} name={s.store_name} logoUrl={null} size="size-12" />
                ))}
              </span>
              <span className="min-w-0 flex-1">
                <span className="font-display block truncate font-semibold">{o.stores.map((s) => s.store_name).join(", ")}</span>
                <span className="mt-0.5 line-clamp-1 text-[0.8125rem] text-muted-foreground">
                  {o.stores.flatMap((s) => s.lines.map((l) => `${l.quantity}× ${l.name}`)).join(", ")}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="num block font-semibold">{formatPaise(o.total_paise)}</span>
                <span className="block text-[0.8125rem] text-muted-foreground">
                  {new Date(o.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                </span>
              </span>
              <span className="flex w-full flex-wrap gap-1.5">
                {[...new Set(o.stores.map((s) => s.status))].map((st) => (
                  <Badge key={st} variant={OPEN.has(st) ? "default" : "secondary"}>
                    {CUSTOMER_STATUS[st]}
                  </Badge>
                ))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
