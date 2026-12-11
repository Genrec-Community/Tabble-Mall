"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, LogOut, ReceiptText, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { OtpFlow } from "@/components/customer/otp-flow";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { notifyGetNotifyPrefs, notifyNotifyConfig, notifySetNotifyPrefs, type CustomerMe } from "@/lib/api";
import { ApiError, unwrap } from "@/lib/api-error";
import { useCustomerSession } from "@/lib/auth/customer-session";

export function CustomerAccount() {
  const { status, me, logout, linkPhone } = useCustomerSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "anon") router.replace("/account/login");
  }, [status, router]);

  if (status !== "authed" || !me) return <p className="p-6 text-muted-foreground">Loading…</p>;

  return (
    <main className="mx-auto w-full max-w-md space-y-4 px-4 pt-4 pb-16">
      <h1 className="font-display text-3xl font-semibold">Your account</h1>

      {me.has_phone ? (
        <div className="lux-card flex items-center gap-4 rounded-3xl p-4">
          <span className="bg-action font-display flex size-14 shrink-0 items-center justify-center rounded-full text-xl font-semibold text-primary-foreground shadow-gold" aria-hidden>
            {(me.name?.trim()?.[0] ?? "").toUpperCase() || <UserRound className="size-6" />}
          </span>
          <div className="min-w-0">
            <p className="truncate font-semibold">{me.name?.trim() || "Welcome"}</p>
            <p className="text-sm text-muted-foreground">Mobile number: <span className="num">{me.phone_masked}</span></p>
          </div>
        </div>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Add your mobile number</CardTitle>
            <CardDescription>We need a verified number before you can place an order.</CardDescription>
          </CardHeader>
          <CardContent>
            <OtpFlow submitLabel="Verify number" onVerified={async (phone, code) => void (await linkPhone(phone, code))} />
          </CardContent>
        </Card>
      )}

      <ProfileForm key={`${me.name}-${me.email}`} me={me} />

      {me.has_phone && <WhatsAppToggle />}

      <Link href="/account/orders" className="lux-card lift flex min-h-14 items-center gap-3 rounded-3xl px-4 py-3 font-semibold">
        <span className="flex size-10 items-center justify-center rounded-full bg-brand-tint text-brand-text"><ReceiptText className="size-5" aria-hidden /></span>
        <span className="flex-1">What you ordered and pickup codes</span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>

      <Button
        variant="outline"
        className="h-11 w-full rounded-full"
        onClick={async () => {
          await logout();
          router.push("/account/login");
        }}
      >
        <LogOut aria-hidden />
        Sign out
      </Button>
    </main>
  );
}

function ProfileForm({ me }: { me: CustomerMe }) {
  const { updateProfile } = useCustomerSession();
  const [name, setName] = useState(me.name ?? "");
  const [email, setEmail] = useState(me.email ?? "");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const changes: { name?: string; email?: string } = {};
    if (name.trim() && name.trim() !== (me.name ?? "")) changes.name = name.trim();
    if (email.trim() && email.trim() !== (me.email ?? "")) changes.email = email.trim();
    if (Object.keys(changes).length === 0) return;
    setBusy(true);
    try {
      await updateProfile(changes);
      toast.success("Saved.");
    } catch (err) {
      toast.error(err instanceof ApiError ? (err.detail ?? err.title) : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="lux-card space-y-4 rounded-3xl p-5">
      <h2 className="font-display text-lg font-semibold">Your details</h2>
      <div className="space-y-2">
        <Label htmlFor="profile-name">Name</Label>
        <Input id="profile-name" className="h-11" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="profile-email">Email</Label>
        <Input id="profile-email" type="email" className="h-11" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <Button type="submit" className="h-11 w-full rounded-full" disabled={busy}>Save</Button>
    </form>
  );
}

/** Order updates on WhatsApp, offered only once the mall has a WhatsApp sender switched on. */
function WhatsAppToggle() {
  const qc = useQueryClient();
  const config = useQuery({ queryKey: ["notify-config"], queryFn: async () => unwrap(await notifyNotifyConfig()), staleTime: 300_000 });
  const prefs = useQuery({
    queryKey: ["notify-prefs"],
    queryFn: async () => unwrap(await notifyGetNotifyPrefs()),
    enabled: config.data?.whatsapp_available === true,
  });
  const save = useMutation({
    mutationFn: async (whatsapp: boolean) => unwrap(await notifySetNotifyPrefs({ body: { whatsapp } })),
    onSuccess: (p) => qc.setQueryData(["notify-prefs"], p),
    onError: () => toast.error("Could not save. Please try again."),
  });
  if (!config.data?.whatsapp_available || !prefs.data) return null;
  return (
    <label className="lux-card flex items-center justify-between gap-4 rounded-3xl p-4">
      <span>
        <span className="block font-medium">WhatsApp updates</span>
        <span className="block text-sm text-muted-foreground">Order confirmed, ready to collect and your receipt, on WhatsApp.</span>
      </span>
      <Switch checked={prefs.data.whatsapp} disabled={save.isPending} onCheckedChange={(on) => save.mutate(on)} aria-label="WhatsApp updates" />
    </label>
  );
}
