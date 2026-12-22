"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BellRing, ChefHat, ReceiptText, ShoppingBag, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { LUX_PRIMARY, Skeleton, withVariant } from "@/components/customer/lux";
import { ConnectionNotice } from "@/components/customer/order-alerts";
import { CountdownRing, FullScreenButton, NotifyOptIn, PickupCodeScreen } from "@/components/customer/order-tracking";
import { RateOrder } from "@/components/customer/rate-order";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ordersCancelMyOrder,
  ordersGetMyOrder,
  type CustomerOrderOut,
  type CustomerStoreOrderOut,
} from "@/lib/api";
import { ApiError, unwrap } from "@/lib/api-error";
import { useCustomerSession } from "@/lib/auth/customer-session";
import { useLiveOrders } from "@/lib/live";
import { formatPaise } from "@/lib/money";
import { CUSTOMER_STATUS, OPEN, SHOW_CODE } from "@/lib/order-status";
import { usePayOrder } from "@/lib/payments/use-pay-order";

export function OrderView({ orderId }: { orderId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { status, me } = useCustomerSession();
  const pay = usePayOrder({ name: me?.name });
  useEffect(() => {
    if (status === "anon")
      router.replace(`/account/login?next=/account/orders/${orderId}`);
  }, [status, router, orderId]);

  const order = useQuery({
    queryKey: ["my-order", orderId],
    queryFn: async () =>
      unwrap(await ordersGetMyOrder({ path: { order_id: orderId } })),
    enabled: status === "authed",
    // The live channel is the fast path; this keeps the page right even if it drops.
    refetchInterval: 15_000,
  });
  const live = useLiveOrders(
    "customer",
    status === "authed" ? { channel: "customer" } : null,
    () => void order.refetch(),
  );

  const cancel = useMutation({
    mutationFn: async (storeOrderId: string) =>
      unwrap(
        await ordersCancelMyOrder({ path: { store_order_id: storeOrderId } }),
      ),
    onSuccess: (updated) => {
      queryClient.setQueryData(["my-order", orderId], updated);
      toast.success("Order cancelled and refunded.");
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError
          ? (err.detail ?? err.title)
          : "Could not cancel.",
      ),
  });

  if (status !== "authed" || order.isLoading) return <OrderSkeleton />;
  if (!order.data)
    return <p className="p-6 text-destructive">Order not found.</p>;
  const data = order.data;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pt-5 pb-16 lg:pt-8">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">Your order</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {data.stores.length === 1 ? data.stores[0].store_name : `${data.stores.length} restaurants`} · <span className="num">{formatPaise(data.total_paise)}</span>
          </p>
        </div>
        {data.mall_slug && (
          <Link href={`/m/${data.mall_slug}`} className="btn-quiet btn-motion flex min-h-11 items-center rounded-full px-5 text-sm font-semibold">
            Order more
          </Link>
        )}
      </header>
      {/* The code first, always in view on a wide screen; each restaurant's progress beside it. */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[24rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        <div className="space-y-4 lg:sticky lg:top-24">
          <OrderCode order={data} />
          {data.pickup_at && (
            <p className="lux-card rounded-2xl p-4 text-sm">
              Scheduled for pickup at{" "}
              <strong>{new Date(data.pickup_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</strong>.
              The stores will have it ready then.
            </p>
          )}
          <ConnectionNotice status={live} />
          {data.stores.some((s) => ["paid", "accepted", "preparing"].includes(s.status)) && <NotifyOptIn />}
          {data.status === "placed" && data.payment?.zoho && (
            <section
              className="lux-card space-y-2 rounded-3xl p-4"
              aria-label="Payment"
            >
              <p className="font-semibold">This order is waiting for payment.</p>
              <p className="text-sm text-muted-foreground">
                The stores only see it once it is paid.
                {data.payment.pay_by &&
                  ` Pay before ${new Date(data.payment.pay_by).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`}
              </p>
              <Button
                onClick={() => pay.mutate(data)}
                disabled={pay.isPending}
                className={cn(LUX_PRIMARY, "h-12 w-full")}
              >
                Pay {formatPaise(data.total_paise)}
              </Button>
            </section>
          )}
          {data.status === "payment_failed" && (
            <p
              role="alert"
              className="rounded-3xl bg-destructive/10 p-5 text-sm"
            >
              This order was not paid in time, so it was not sent to the stores. If
              you were charged, the money is refunded automatically, except the 0.5%
              payment gateway fee.
            </p>
          )}
        </div>
        <div className="min-w-0 space-y-4">
          {data.stores.map((s) => (
            <StoreOrderCard
              key={s.id}
              orderId={orderId}
              order={s}
              cancelling={cancel.isPending}
              onCancel={() => cancel.mutate(s.id)}
            />
          ))}
        </div>
      </div>
    </main>
  );
}

const PROGRESS = [
  "paid",
  "accepted",
  "preparing",
  "ready",
  "picked_up",
] as const;
const PROGRESS_LABEL = {
  paid: "Placed",
  accepted: "Accepted",
  preparing: "Preparing",
  ready: "Ready",
  picked_up: "Collected",
} as const;

const PROGRESS_ICON = { paid: ReceiptText, accepted: ThumbsUp, preparing: ChefHat, ready: BellRing, picked_up: ShoppingBag } as const;

function StoreOrderCard({
  order,
  orderId,
  cancelling,
  onCancel,
}: {
  order: CustomerStoreOrderOut;
  orderId: string;
  cancelling: boolean;
  onCancel: () => void;
}) {
  const ready = order.status === "ready";
  const at = PROGRESS.indexOf(order.status as (typeof PROGRESS)[number]);
  return (
    <section
      className={cn(
        "lux-card space-y-5 rounded-3xl p-5 sm:p-7",
        ready && "ring-2 ring-status-ready/50",
      )}
      aria-label={order.store_name}
    >
      <div className="flex flex-col items-start gap-2 sm:flex-row sm:justify-between sm:gap-3">
        <h2 className="font-display min-w-0 text-xl leading-tight font-semibold">
          {order.store_name}
          <span className="num block font-sans text-sm font-normal text-muted-foreground">
            Order #{order.order_no}
          </span>
        </h2>
        <Badge
          variant={OPEN.has(order.status) ? "default" : "secondary"}
          className={cn("shrink-0", ready && "bg-status-ready text-white")}
        >
          {CUSTOMER_STATUS[order.status]}
        </Badge>
      </div>
      {at >= 0 && <CountdownRing order={order} />}
      {at >= 0 && (
        <ol aria-label="Progress" className="flex">
          {PROGRESS.map((p, i) => {
            const Icon = PROGRESS_ICON[p];
            return (
              <li key={p} aria-current={i === at ? "step" : undefined} className="relative flex-1 text-center">
                {i > 0 && (
                  <span
                    aria-hidden="true"
                    className={cn("absolute top-[1.125rem] right-1/2 h-1 w-full -translate-y-1/2", i <= at ? "bg-chart-bar" : "bg-secondary")}
                  />
                )}
                <span
                  aria-hidden="true"
                  className={cn(
                    "relative z-10 mx-auto flex size-9 items-center justify-center rounded-full",
                    i <= at ? "bg-action text-primary-foreground" : "bg-secondary text-muted-foreground",
                    i === at && "ring-4 ring-primary/20",
                  )}
                >
                  <Icon className="size-4" />
                </span>
                <span className={cn("mt-2 block text-[0.8125rem] leading-tight", i === at ? "font-semibold" : i < at ? "" : "text-muted-foreground")}>
                  {PROGRESS_LABEL[p]}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {order.reason && (
        <p className="text-sm text-muted-foreground">Reason: {order.reason}</p>
      )}
      <ul className="divide-y divide-border text-sm">
        {order.lines.map((l, i) => (
          <li key={i} className="flex justify-between gap-3 py-1.5">
            <span>
              {l.quantity} × {withVariant(l.name, l.variant_name)}
              {l.options.length > 0 && (
                <span className="text-muted-foreground">
                  {" "}
                  — {l.options.map((o) => String(o.name)).join(", ")}
                </span>
              )}
            </span>
            <span className="num">{formatPaise(l.line_total_paise)}</span>
          </li>
        ))}
      </ul>
      {(order.discounts ?? []).map((d) => (
        <p key={`${d.kind}-${d.name}`} className="flex justify-between text-sm text-status-ready">
          <span>{d.kind === "combo" ? "Combo" : "Offer"}: {d.name}</span>
          <span>−{formatPaise(d.amount_paise)}</span>
        </p>
      ))}
      <p className="flex justify-between text-base font-semibold">
        <span>Total</span>
        <span className="num">{formatPaise(order.total_paise)}</span>
      </p>
      <RateOrder order={order} orderId={orderId} />
      {order.status === "paid" && (
        <div className="space-y-1">
          <Button
            variant="outline"
            size="sm"
            onClick={onCancel}
            disabled={cancelling}
            className="rounded-full"
          >
            Cancel this order
          </Button>
          <p className="text-xs text-muted-foreground">
            You get your money back except the 0.5% payment gateway fee, which
            is not refundable.
          </p>
        </div>
      )}
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">History</summary>
        <ol className="mt-1 space-y-0.5">
          {order.steps
            .filter((s) => s.status !== "pending_payment")
            .map((s, i) => (
              <li key={i}>
                {new Date(s.at).toLocaleTimeString()} —{" "}
                {CUSTOMER_STATUS[s.status]}
              </li>
            ))}
        </ol>
      </details>
    </section>
  );
}

/**
 * The order's one pickup code (owner, 2026-11-24): the same four digits at every restaurant in the
 * order, shown once at the top while any part of it is still to be collected.
 */
function OrderCode({ order }: { order: CustomerOrderOut }) {
  const [big, setBig] = useState(false);
  const open = order.stores.filter((s) => SHOW_CODE.has(s.status));
  if (open.length === 0) return null;
  const code = open[0].pickup_code;
  const ready = open.filter((s) => s.status === "ready");
  const where =
    order.stores.length === 1
      ? `the ${order.stores[0].store_name} counter`
      : "every restaurant's counter";
  return (
    <section aria-label="Code to collect your order" className="ticket-wrap text-center">
      {/* A paper ticket: the code on the upper part, where to show it below the tear. */}
      <div className="ticket overflow-hidden rounded-[1.75rem] [--notch:11.5rem]">
        <div className={cn("flex h-[11.5rem] flex-col items-center justify-center px-5", ready.length > 0 && "bg-status-ready text-white")}>
          <p className={cn("text-sm font-semibold", ready.length === 0 && "text-muted-foreground")}>Your pickup code</p>
          <p
            className="font-display mt-3 ps-[0.2em] text-[4.5rem] leading-none font-bold tracking-[0.2em] tabular-nums"
            aria-label={`Pickup code ${code.split("").join(" ")}`}
          >
            {code}
          </p>
        </div>
        <div className="perforation mx-5 px-1 pt-5 pb-6">
          <p className="text-sm text-muted-foreground">
            {ready.length > 0
              ? `Ready now at ${ready.map((s) => s.store_name).join(", ")}. Show this code at the counter.`
              : `One code for your whole order. Show it at ${where}.`}
          </p>
          <FullScreenButton onClick={() => setBig(true)} />
        </div>
      </div>
      {big && <PickupCodeScreen code={code} stores={open} onClose={() => setBig(false)} />}
    </section>
  );
}

function OrderSkeleton() {
  return (
    <main
      role="status"
      aria-label="Loading your order"
      className="mx-auto w-full max-w-6xl space-y-4 px-4 pt-8"
    >
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-56" />
      <Skeleton className="h-40" />
    </main>
  );
}
