"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ReceiptText } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { LUX_PRIMARY, Skeleton } from "@/components/customer/lux";
import { Badge } from "@/components/ui/badge";
import { ordersListMyOrders } from "@/lib/api";
import { unwrap } from "@/lib/api-error";
import { useCustomerSession } from "@/lib/auth/customer-session";
import { useLiveOrders } from "@/lib/live";
import { lastMall } from "@/lib/customer/nav";
import { formatPaise } from "@/lib/money";
import { CUSTOMER_STATUS } from "@/lib/order-status";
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
    <main className="mx-auto w-full max-w-2xl space-y-4 px-4 pt-4 pb-16">
      <h1 className="font-display text-3xl font-semibold">My orders</h1>
      {items.length === 0 && (
        <div className="lux-card flex flex-col items-center gap-3 rounded-3xl px-6 py-12 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-brand-tint text-brand-text">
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
          <li key={o.id} className="lux-card rounded-3xl p-4">
            <Link href={`/account/orders/${o.id}`} className="block space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold">
                  {o.stores.map((s) => s.store_name).join(", ")}
                </span>
                <span className="text-lux-orange">
                  {formatPaise(o.total_paise)}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {o.stores.map((s) => (
                  <Badge key={s.id} variant="secondary">
                    {s.store_name}: {CUSTOMER_STATUS[s.status]}
                  </Badge>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {new Date(o.created_at).toLocaleString()}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
