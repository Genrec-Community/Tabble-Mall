"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { LUX_PRIMARY, Skeleton } from "@/components/customer/lux";
import { PoweredBySwiggy } from "@/components/customer/swiggy-badge";
import { swiggyCallback } from "@/lib/api";
import { ApiError, unwrap } from "@/lib/api-error";
import { useCustomerSession } from "@/lib/auth/customer-session";
import { lastMall } from "@/lib/customer/nav";
import { safeNext } from "@/lib/auth/safe-next";
import { cn } from "@/lib/utils";

const noSubscribe = () => () => {};

/** Finishes Swiggy sign-in: hands the one-time code to our API, then returns to the delivery page. */
export function SwiggyCallback() {
  const router = useRouter();
  const params = useSearchParams();
  const { status } = useCustomerSession();
  const [error, setError] = useState<string | null>(null);
  const sent = useRef(false);
  const code = params.get("code");
  const state = params.get("state");
  const refused = params.get("error");

  useEffect(() => {
    if (status !== "authed" || sent.current || !code || !state) return;
    sent.current = true; // the code works once; never send it twice
    void (async () => {
      try {
        const out = unwrap(await swiggyCallback({ body: { code, state } }));
        router.replace(safeNext(out.return_to) ?? "/");
      } catch (e) {
        setError(e instanceof ApiError ? (e.detail ?? e.title) : "Swiggy sign-in did not finish.");
      }
    })();
  }, [status, code, state, router]);

  const mall = useSyncExternalStore(noSubscribe, lastMall, () => null);
  const back = mall ? `/m/${mall}/delivery` : "/";
  const problem =
    error ??
    (refused || !code || !state ? "Swiggy sign-in was cancelled or did not finish." : null) ??
    (status === "anon" ? "Sign in to MallT first, then connect Swiggy again." : null);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col items-center gap-4 px-4 py-16 text-center">
      <PoweredBySwiggy />
      {problem ? (
        <>
          <h1 className="font-display text-2xl font-semibold">We could not connect Swiggy</h1>
          <p role="alert" className="text-sm text-muted-foreground">{problem}</p>
          <Link href={back} className={cn(LUX_PRIMARY, "inline-flex min-h-12 items-center px-6 text-sm")}>
            Try again
          </Link>
        </>
      ) : (
        <div role="status" aria-label="Connecting Swiggy" className="w-full space-y-3">
          <p className="text-sm text-muted-foreground">Connecting your Swiggy account…</p>
          <Skeleton className="h-24" />
        </div>
      )}
    </main>
  );
}
