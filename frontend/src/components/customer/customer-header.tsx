"use client";

import Link from "next/link";
import { InstallButton } from "@/components/customer/pwa";
import { BrandLockup } from "@/components/brand-logo";
import { ThemeSwitch } from "@/components/theme-switch";
import { usePathname, useRouter } from "next/navigation";
import { ChevronLeft, ClipboardList, ShoppingBag, UserRound } from "lucide-react";
import { useCartSummary } from "@/components/customer/use-quick-add";
import { useEffect, useSyncExternalStore } from "react";

const noSubscribe = () => () => {};
import { useCustomerSession } from "@/lib/auth/customer-session";
import {
  canGoBack,
  lastMall,
  notePageView,
  parentOf,
  rememberMall,
} from "@/lib/customer/nav";

export { cartQueryKey, useCart } from "@/lib/customer/use-cart";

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

/** The sticky bar over every customer page: back, home and the look switch. On a wide screen it
 * also carries my orders, account and cart; a phone has the tab bar at the bottom for those. */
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
  const { count } = useCartSummary(mall);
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
          // A phone has the tab bar for these; the header keeps them only on a wide screen.
          <nav aria-label="Your account" className="hidden items-center lg:flex">
            <Link href="/account/orders" className="flex min-h-11 items-center gap-1.5 rounded-full px-3 hover:bg-secondary">
              <ClipboardList className="size-4" aria-hidden="true" />
              My orders
            </Link>
            <Link href="/account" className="flex min-h-11 items-center gap-1.5 rounded-full px-3 hover:bg-secondary">
              <UserRound className="size-4" aria-hidden="true" />
              Account
            </Link>
            {mall && (
              <Link href={`/m/${mall}/cart`} className="flex min-h-11 items-center gap-1.5 rounded-full px-3 hover:bg-secondary">
                <ShoppingBag className="size-4" aria-hidden="true" />
                Cart
                {count > 0 && <span className="rounded-full bg-gold px-1.5 text-xs font-semibold text-on-gold">{count}</span>}
              </Link>
            )}
          </nav>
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
