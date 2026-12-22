"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import { useCartSummary } from "@/components/customer/use-quick-add";
import { cn } from "@/lib/utils";
import { formatPrice } from "@/lib/money";

/**
 * The floating bar at the foot of the mall and store pages (after Tabble's "Review order" bar).
 * It sits in the customer dock (above the phone's tab bar) and gives a small bump each time
 * something is added. It shows only when the cart has something in it: a permanently visible empty bar teaches people
 * to ignore that part of the screen. Not on the cart page itself, nor beside a restaurant's cart panel.
 */
export function CartBar({ mallSlug }: { mallSlug: string }) {
  const pathname = usePathname();
  const { count, totalPaise, stores } = useCartSummary(mallSlug);
  if (count === 0 || pathname.endsWith("/cart")) return null;
  return (
    <div key={count} className={cn("pointer-events-none motion-safe:animate-[pop_350ms_ease-out]", pathname.includes("/s/") && "lg:hidden")}>
      <Link
        href={`/m/${mallSlug}/cart`}
        aria-label={`View cart, ${count} ${count === 1 ? "item" : "items"}, ${formatPrice(totalPaise)}`}
        className="lux-gradient pointer-events-auto mx-auto flex min-h-[3.75rem] max-w-md items-center justify-between gap-3 rounded-2xl px-4 transition hover:brightness-110 active:scale-[0.98]"
      >
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="text-xs font-semibold opacity-90">
            {count} {count === 1 ? "item" : "items"}
            {stores > 1 ? ` · ${stores} restaurants` : ""}
          </span>
          <span className="text-base font-semibold tabular-nums">
            {formatPrice(totalPaise)}
            <span className="ms-1.5 text-xs font-semibold opacity-90">· no extra charges</span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-[0.9375rem] font-semibold">
          <ShoppingBag className="size-4" aria-hidden="true" /> View cart
        </span>
      </Link>
    </div>
  );
}
