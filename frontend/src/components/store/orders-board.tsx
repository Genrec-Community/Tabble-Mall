"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AlertTriangle, Bell, BellOff, CalendarClock, Clock, Maximize2, Minimize2, Printer, ReceiptText } from "lucide-react";
import { ThemeSwitch } from "@/components/theme-switch";
import { EmptyState, PageHeader, Pill, Segmented } from "@/components/dash";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  storeOrdersAccept,
  storeOrdersCancelOrder,
  storeOrdersListStoreOrders,
  storeOrdersPreparing,
  storeOrdersReady,
  storeOrdersRejectOrder,
  storeOrdersReprintOrder,
  storeOrdersVerifyPickup,
  type StoreOrderOut,
} from "@/lib/api";
import { ApiError, unwrap } from "@/lib/api-error";
import { useLiveOrders } from "@/lib/live";
import { formatPaise } from "@/lib/money";
import { STORE_STATUS } from "@/lib/order-status";
import { cn } from "@/lib/utils";
import { useStaffSession } from "@/lib/auth/staff-session";
import type { Scope } from "@/lib/auth/permissions";

const COLUMNS = [
  { key: "new", title: "New", short: "New", statuses: ["paid"], bar: "bg-status-new-fill", hint: "Accept or reject" },
  { key: "kitchen", title: "In the kitchen", short: "Kitchen", statuses: ["accepted", "preparing"], bar: "bg-status-preparing-fill", hint: "Being made" },
  { key: "ready", title: "Ready for pickup", short: "Ready", statuses: ["ready"], bar: "bg-status-ready-fill", hint: "Ask for the code" },
] as const;

/** Edge colour by urgency, as Tabble's kitchen tickets do (never the only signal: the pill says it too). */
const EDGE: Record<string, string> = {
  paid: "before:bg-status-new-fill",
  accepted: "before:bg-status-accepted-fill",
  preparing: "before:bg-status-preparing-fill",
  ready: "before:bg-status-ready-fill",
};
const TONE = { paid: "new", accepted: "accepted", preparing: "preparing", ready: "ready" } as const;

/** Ticket age: neutral, then amber, then red, always shown with the minutes (never colour alone). */
export const AGE_WARN_MIN = 8;
export const AGE_LATE_MIN = 15;
export function ageLevel(minutes: number, status: string): "ok" | "warn" | "late" {
  if (status === "ready") return "ok";
  return minutes >= AGE_LATE_MIN ? "late" : minutes >= AGE_WARN_MIN ? "warn" : "ok";
}

function minutesSince(iso: string, now: number) {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
}

function beep() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    osc.frequency.value = 880;
    osc.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    /* no audio available — the board still updates */
  }
}

export function OrdersBoard({ scope }: { scope: Scope }) {
  const { storeId } = useParams<{ storeId: string }>();
  const queryClient = useQueryClient();
  const { can } = useStaffSession();
  const [sound, setSound] = useState(true);
  const soundRef = useRef(sound);
  useEffect(() => {
    soundRef.current = sound;
  }, [sound]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  // A phone shows one step at a time; a wide screen shows all three side by side.
  const [shown, setShown] = useState<(typeof COLUMNS)[number]["key"]>("new");
  const { kitchen, enter, leave } = useKitchenScreen();
  const [collecting, setCollecting] = useState<StoreOrderOut | null>(null);
  const [declining, setDeclining] = useState<{ order: StoreOrderOut; kind: "reject" | "cancel" } | null>(null);

  const key = ["store-orders", storeId];
  const orders = useQuery({
    queryKey: key,
    queryFn: async () => unwrap(await storeOrdersListStoreOrders({ path: { store_id: storeId }, query: { view: "active" } })),
    refetchInterval: 20_000,
  });
  useLiveOrders("staff", { channel: "store", store_id: storeId }, (message) => {
    void queryClient.invalidateQueries({ queryKey: key });
    if (message?.type === "order.created" && soundRef.current) {
      beep();
      toast.info(`New order #${message.order_no ?? ""}`);
    }
  });

  const step = useMutation({
    mutationFn: async (v: { id: string; to: "accept" | "preparing" | "ready" }) => {
      const fn = { accept: storeOrdersAccept, preparing: storeOrdersPreparing, ready: storeOrdersReady }[v.to];
      return unwrap(await fn({ path: { store_id: storeId, order_id: v.id } }));
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: key }),
    onError: (err) => toast.error(err instanceof ApiError ? (err.detail ?? err.title) : "That did not work."),
  });

  const reprint = useMutation({
    mutationFn: async (v: { id: string; what: "ticket" | "bill" }) =>
      unwrap(await storeOrdersReprintOrder({ path: { store_id: storeId, order_id: v.id }, body: { what: v.what } })),
    onSuccess: (_, v) => toast.success(v.what === "ticket" ? "Kitchen ticket sent to the printer." : "Bill sent to the printer."),
    onError: (err) => toast.error(err instanceof ApiError ? (err.detail ?? err.title) : "Could not print."),
  });

  const items = orders.data?.items ?? [];
  const canCancel = can("store.order.cancel", scope);
  const canPrint = can("store.order.print", scope);

  return (
    <section className={cn("space-y-5", kitchen && "fixed inset-0 z-40 overflow-y-auto bg-background p-4 sm:p-6")}>
      <PageHeader
        title="Orders"
        description={kitchen ? undefined : "New orders appear here the moment they are paid. Move each one along as you cook."}
        actions={
          <>
            <label className="chip flex h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-semibold">
              <input type="checkbox" className="size-4 accent-primary" checked={sound} onChange={(e) => setSound(e.target.checked)} />
              {sound ? <Bell className="size-4" aria-hidden /> : <BellOff className="size-4 text-muted-foreground" aria-hidden />}
              <span className="sr-only sm:not-sr-only">Sound alert for new orders</span>
            </label>
            {kitchen && <ThemeSwitch withLabel className="chip h-11 px-4" />}
            <Button variant="outline" className="h-11 rounded-full" onClick={kitchen ? leave : enter}>
              {kitchen ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
              {kitchen ? "Leave kitchen screen" : "Kitchen screen"}
            </Button>
          </>
        }
      />
      {orders.isLoading && <p className="text-muted-foreground">Loading…</p>}
      {orders.isError && (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-destructive/10 px-4 py-3 text-sm font-medium">
          The orders could not be loaded. The board keeps trying.
          <Button size="sm" variant="outline" onClick={() => void orders.refetch()}>Try now</Button>
        </p>
      )}
      <Segmented
        label="Step"
        className="sticky top-16 z-10 flex w-full lg:hidden"
        value={shown}
        onChange={setShown}
        options={COLUMNS.map((c) => ({
          value: c.key,
          label: (
            <>
              {c.short}
              <span className="num text-xs">{items.filter((o) => (c.statuses as readonly string[]).includes(o.status)).length}</span>
            </>
          ),
        }))}
      />
      <div className="grid items-start gap-4 lg:grid-cols-3 lg:gap-5">
        {COLUMNS.map((col) => {
          // Oldest first, as a kitchen works: the order that has waited longest is at the top.
          const inColumn = items
            .filter((o) => (col.statuses as readonly string[]).includes(o.status))
            .sort((a, b) => a.created_at.localeCompare(b.created_at));
          return (
            <div key={col.title} role="group" aria-label={col.title} className={cn("rounded-3xl bg-muted/60 lg:block lg:min-h-[60vh]", shown !== col.key && "hidden")}>
              <div className="flex items-center gap-3 px-5 pt-4 pb-3">
                <span className={cn("size-3 rounded-full", col.bar)} aria-hidden />
                <h2 className="font-display text-base font-semibold">{col.title}</h2>
                <span className="num ml-auto flex h-8 min-w-8 items-center justify-center rounded-full bg-card px-2.5 text-sm font-semibold shadow-xs">
                  {inColumn.length}
                </span>
              </div>
              <div className={cn("space-y-3 px-3 pb-3", kitchen && "2xl:grid 2xl:grid-cols-2 2xl:gap-3 2xl:space-y-0")}>
                {inColumn.length === 0 && <EmptyState title="Nothing here">{col.hint}</EmptyState>}
                {inColumn.map((o) => (
                  <OrderCard
                    key={o.id}
                    now={now}
                    order={o}
                    busy={step.isPending}
                    canCancel={canCancel}
                    canPrint={canPrint}
                    onStep={(to) => step.mutate({ id: o.id, to })}
                    onReject={() => setDeclining({ order: o, kind: "reject" })}
                    onCancel={() => setDeclining({ order: o, kind: "cancel" })}
                    onCollect={() => setCollecting(o)}
                    onReprint={(what) => reprint.mutate({ id: o.id, what })}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {collecting && <CollectDialog order={collecting} storeId={storeId} onClose={() => { setCollecting(null); void queryClient.invalidateQueries({ queryKey: key }); }} />}
      {declining && <DeclineDialog {...declining} storeId={storeId} onClose={() => { setDeclining(null); void queryClient.invalidateQueries({ queryKey: key }); }} />}
    </section>
  );
}

/** The board over the whole screen, for the tablet or monitor in the kitchen: no sidebar, and the
 * browser goes full screen where it can. Leaving full screen (Esc) leaves it too. */
function useKitchenScreen() {
  const [kitchen, setKitchen] = useState(false);
  useEffect(() => {
    const onChange = () => !document.fullscreenElement && setKitchen(false);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  return {
    kitchen,
    enter: () => {
      setKitchen(true);
      // Not on an iPhone, and a browser may refuse: the board still covers the page.
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
    },
    leave: () => {
      setKitchen(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    },
  };
}

function OrderCard(props: {
  order: StoreOrderOut;
  now: number;
  busy: boolean;
  canCancel: boolean;
  canPrint: boolean;
  onStep: (to: "accept" | "preparing" | "ready") => void;
  onReject: () => void;
  onCancel: () => void;
  onCollect: () => void;
  onReprint: (what: "ticket" | "bill") => void;
}) {
  const { order: o, busy } = props;
  const waited = minutesSince(o.created_at, props.now);
  const tone = TONE[o.status as keyof typeof TONE] ?? "neutral";
  const age = ageLevel(waited, o.status);
  return (
    <article
      className={`relative space-y-3 overflow-hidden surface rounded-3xl p-5 pl-6 before:absolute before:inset-y-0 before:left-0 before:w-1.5 ${age === "late" ? "before:bg-status-late" : (EDGE[o.status] ?? "")}`}
      aria-label={`Order ${o.order_no}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="num text-[2.25rem] leading-none font-bold">#{o.order_no}</h3>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {o.customer_name ?? "Customer"}
            {o.customer_phone ? ` · ${o.customer_phone}` : ""}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Pill tone={tone}>{STORE_STATUS[o.status]}</Pill>
          <span
            className={`num flex items-center gap-1 rounded-md px-1.5 py-0.5 text-sm font-semibold ${
              age === "late" ? "bg-status-late text-white" : age === "warn" ? "bg-status-preparing-fill text-ink" : "text-muted-foreground"
            }`}
            title={new Date(o.created_at).toLocaleTimeString()}
          >
            {age === "late" ? <AlertTriangle className="size-3.5" aria-hidden /> : <Clock className="size-3.5" aria-hidden />}
            {waited < 1 ? "just now" : `${waited} min`}
          </span>
        </div>
      </div>
      {o.pickup_at && (
        <p className="flex items-center gap-2 rounded-md bg-status-preparing-fill/15 px-2.5 py-1.5 text-sm font-semibold text-status-preparing">
          <CalendarClock className="size-4" aria-hidden />
          Scheduled: pickup at {new Date(o.pickup_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
        </p>
      )}
      <ul className="space-y-2 border-y py-3 text-base">
        {o.lines.map((l, i) => (
          <li key={i} className="flex gap-2.5">
            <span className="num flex h-6 min-w-7 shrink-0 items-center justify-center rounded bg-secondary px-1 text-sm font-semibold text-primary">
              {l.quantity}×
            </span>
            <span className="min-w-0">
              <span className="font-semibold">{l.name}{l.variant_name ? ` (${l.variant_name})` : ""}</span>
              {l.options.length > 0 && <span className="text-muted-foreground"> — {l.options.map((x) => String(x.name)).join(", ")}</span>}
              {l.note && <em className="block text-xs text-brand-text">Note: {l.note}</em>}
            </span>
          </li>
        ))}
      </ul>
      {o.note && <p className="rounded-md bg-secondary px-2.5 py-1.5 text-sm">Order note: {o.note}</p>}
      {(o.discounts ?? []).map((d, i) => (
        <p key={i} className="text-xs text-muted-foreground">
          {d.kind === "combo" ? "Combo" : "Offer"}: {d.name} − {formatPaise(d.amount_paise)}
        </p>
      ))}
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Total</span>
        <span className="num font-semibold">{formatPaise(o.total_paise)}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {o.status === "paid" && (
          <>
            <Button className="h-14 flex-1 rounded-2xl text-base font-semibold" disabled={busy} onClick={() => props.onStep("accept")}>Accept</Button>
            <Button className="h-14 rounded-2xl" variant="outline" onClick={props.onReject}>Reject</Button>
          </>
        )}
        {o.status === "accepted" && <Button className="h-14 flex-1 rounded-2xl text-base font-semibold" disabled={busy} onClick={() => props.onStep("preparing")}>Start preparing</Button>}
        {o.status === "preparing" && <Button className="h-14 flex-1 rounded-2xl text-base font-semibold" disabled={busy} onClick={() => props.onStep("ready")}>Mark ready</Button>}
        {o.status === "ready" && <Button className="h-14 flex-1 rounded-2xl bg-status-ready-fill text-base font-semibold text-white hover:bg-status-ready-fill/90" onClick={props.onCollect}>Customer collecting…</Button>}
      </div>
      {(props.canPrint || (props.canCancel && o.status !== "paid")) && (
        <div className="flex flex-wrap gap-1 border-t pt-2">
          {props.canPrint && (
            <>
              <Button size="sm" variant="ghost" onClick={() => props.onReprint("ticket")}><Printer aria-hidden />Print KOT</Button>
              <Button size="sm" variant="ghost" onClick={() => props.onReprint("bill")}><ReceiptText aria-hidden />Print bill</Button>
            </>
          )}
          {props.canCancel && o.status !== "paid" && (
            <Button size="sm" variant="ghost" className="ml-auto text-destructive hover:text-destructive" onClick={props.onCancel}>Cancel</Button>
          )}
        </div>
      )}
    </article>
  );
}

function CollectDialog({ order, storeId, onClose }: { order: StoreOrderOut; storeId: string; onClose: () => void }) {
  const [code, setCode] = useState("");
  const verify = useMutation({
    mutationFn: async () => unwrap(await storeOrdersVerifyPickup({ path: { store_id: storeId, order_id: order.id }, body: { code } })),
    onSuccess: () => { toast.success(`Order #${order.order_no} handed over.`); onClose(); },
    onError: (err) => toast.error(err instanceof ApiError ? (err.detail ?? err.title) : "Could not check the code."),
  });
  function submit(e: FormEvent) { e.preventDefault(); verify.mutate(); }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Hand over order #{order.order_no}</DialogTitle>
            <DialogDescription>Ask the customer for the 4-digit code on their phone.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="pickup-code">Pickup code</Label>
            <Input id="pickup-code" inputMode="numeric" autoComplete="off" maxLength={4} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="text-center font-mono text-2xl tracking-[0.5em]" />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={code.length !== 4 || verify.isPending}>Confirm pickup</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeclineDialog({ order, kind, storeId, onClose }: { order: StoreOrderOut; kind: "reject" | "cancel"; storeId: string; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const run = useMutation({
    mutationFn: async () => {
      const fn = kind === "reject" ? storeOrdersRejectOrder : storeOrdersCancelOrder;
      return unwrap(await fn({ path: { store_id: storeId, order_id: order.id }, body: { reason: reason.trim() } }));
    },
    onSuccess: () => { toast.success("The customer was refunded."); onClose(); },
    onError: (err) => toast.error(err instanceof ApiError ? (err.detail ?? err.title) : "That did not work."),
  });
  function submit(e: FormEvent) { e.preventDefault(); run.mutate(); }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{kind === "reject" ? "Reject" : "Cancel"} order #{order.order_no}?</DialogTitle>
            <DialogDescription>The customer is refunded what you received (the 0.5% payment fee is not refundable) and sees your reason.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="reason">Reason</Label>
            <Input id="reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="submit" variant="destructive" disabled={!reason.trim() || run.isPending}>{kind === "reject" ? "Reject order" : "Cancel order"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
