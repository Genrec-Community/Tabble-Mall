"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { InstallButton } from "@/components/customer/pwa";
import { BrandLockup } from "@/components/brand-logo";
import { ThemeSwitch } from "@/components/theme-switch";
import { usePathname, useRouter } from "next/navigation";
import { ChevronLeft, ClipboardList, ShoppingBag } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

const noSubscribe = () => () => {};
import { cartGetCart } from "@/lib/api";
import { unwrap } from "@/lib/api-error";
import { useCustomerSession } from "@/lib/auth/customer-session";
import {
  canGoBack,
  lastMall,
  notePageView,
  parentOf,
  rememberMall,
} from "@/lib/customer/nav";

export function cartQueryKey(mallSlug: string) {
  return ["cart", mallSlug] as const;
}

/** Cart for the signed-in customer; nothing is fetched for visitors who are not signed in. */
export function useCart(mallSlug: string) {
  const { status } = useCustomerSession();
  return useQuery({
    queryKey: cartQueryKey(mallSlug),
    queryFn: async () =>
      unwrap(await cartGetCart({ path: { mall_slug: mallSlug } })),
    enabled: status === "authed" && mallSlug !== "",
  });
}

/**
 * Back: the browser's own back when the previous page was ours (so scroll position and the
 * phone's back gesture agree), otherwise the page "up" from here.
 */
export function BackButton({ fallback }: { fallback: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => (canGoBack() ? router.back() : router.push(fallback))}
      aria-label="Back"
      className="-ms-2 flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-secondary active:scale-95"
    >
      <ChevronLeft className="size-6" aria-hidden="true" />
    </button>
  );
}

/** The sticky glass bar over every customer page: back, home, my orders, cart and sign-in. */
export function CustomerHeader({ mallSlug }: { mallSlug?: string }) {
  const pathname = usePathname();
  const { status } = useCustomerSession();
  // The account pages have no mall in their URL: offer the one the customer last browsed.
  const remembered = useSyncExternalStore(noSubscribe, lastMall, () => null);
  useEffect(() => {
    if (mallSlug) rememberMall(mallSlug);
  }, [mallSlug]);
  useEffect(() => notePageView(), [pathname]);

  const mall = mallSlug ?? remembered ?? "";
  const cart = useCart(mall);
  const count =
    cart.data?.stores.reduce(
      (n, s) => n + s.lines.reduce((m, l) => m + l.quantity, 0),
      0,
    ) ?? 0;
  const home = mall ? `/m/${mall}` : "/account/orders";
  const up = parentOf(pathname, mall || null);

  return (
    <header className="lux-glass sticky top-0 z-20 border-x-0 border-t-0">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-1 px-4 text-sm">
        {up && <BackButton fallback={up} />}
        <Link
          href={home}
          aria-label="MallT home"
          className="me-auto flex min-h-11 items-center"
        >
          <BrandLockup logoClassName="size-10" />
        </Link>
        <InstallButton />
        <ThemeSwitch className="px-2.5" />
        {status === "authed" ? (
          <>
            <Link
              href="/account/orders"
              className="flex min-h-11 items-center gap-1.5 rounded-full px-3 hover:bg-secondary"
            >
              <ClipboardList className="size-4" aria-hidden="true" />
              <span className="max-sm:sr-only">My orders</span>
            </Link>
            {mall && (
              <Link
                href={`/m/${mall}/cart`}
                className="flex min-h-11 items-center gap-1.5 rounded-full px-3 hover:bg-secondary"
              >
                <ShoppingBag className="size-4" aria-hidden="true" />
                Cart
                {count > 0 && (
                  <span className="rounded-full bg-gold px-1.5 text-xs font-semibold text-on-gold">
                    {count}
                  </span>
                )}
              </Link>
            )}
          </>
        ) : (
          status === "anon" && (
            <Link
              href={`/account/login?next=${encodeURIComponent(pathname === "/account/login" ? home : pathname)}`}
              className="bg-action btn-motion shadow-gold flex min-h-11 items-center rounded-full px-5 font-semibold text-primary-foreground"
            >
              Sign in
            </Link>
          )
        )}
      </div>
    </header>
  );
}
