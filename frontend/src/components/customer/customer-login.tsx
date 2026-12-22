"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { GoogleButton } from "@/components/customer/google-button";
import { HeroWaves } from "@/components/hero";
import { OtpFlow } from "@/components/customer/otp-flow";
import type { CustomerMe } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { useCustomerSession } from "@/lib/auth/customer-session";
import { safeNext } from "@/lib/auth/safe-next";

export function CustomerLogin() {
  const { verifyOtp, googleLogin } = useCustomerSession();
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));

  // Ordering needs a verified phone, so a Google sign-in without one lands on the account page.
  const done = (me: CustomerMe) => router.push(me.has_phone && next ? next : "/account");

  return (
    <div className="mx-auto w-full max-w-md sm:pt-10">
      <section className="hero gilt rounded-[1.75rem] px-5 pt-10 pb-7 sm:px-8 sm:pt-14">
        <HeroWaves />
        <h1 className="font-display max-w-60 text-3xl leading-tight font-bold">
          Good food, <span className="text-brand-text">one step away.</span>
        </h1>
        <p className="hero-soft mt-2 mb-7 text-sm">Sign in with your mobile number. No password to remember.</p>
        <div className="space-y-6">
        <OtpFlow submitLabel="Verify and sign in" onVerified={async (phone, code) => done(await verifyOtp(phone, code))} />
        <GoogleButton
          onCredential={async (token) => {
            try {
              done(await googleLogin(token));
            } catch (err) {
              toast.error(err instanceof ApiError ? (err.detail ?? err.title) : "Google sign-in failed.");
            }
          }}
        />
        </div>
      </section>
    </div>
  );
}
