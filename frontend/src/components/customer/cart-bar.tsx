"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import { useCart } from "@/components/customer/customer-header";
import { formatPrice } from "@/lib/money";

/**
 * The floating bar at the foot of the mall and store pages (after Tabble's "Review order" bar).
 * It sits in the customer dock (above the phone's tab bar) and gives a small bump each time
 * something is added. It shows only when the cart has something in it: a permanently visible empty bar teaches people
 * to ignore that part of the screen. Not on the cart page itself.
 */
export function CartBar({ mallSlug }: { mallSlug: string }) {
  const pathname = usePathname();
  const cart = useCart(mallSlug);
  const data = cart.data;
  const count = data?.stores.reduce((n, s) => n + s.lines.reduce((m, l) => m + l.quantity, 0), 0) ?? 0;
  if (count === 0 || !data || pathname.endsWith("/cart")) return null;
  const stores = data.stores.length;
  return (
    <div key={count} className="pointer-events-none motion-safe:animate-[pop_350ms_ease-out]">
      <Link
        href={`/m/${mallSlug}/cart`}
        aria-label={`View cart, ${count} ${count === 1 ? "item" : "items"}, ${formatPrice(data.total_paise)}`}
        className="lux-gradient pointer-events-auto mx-auto flex min-h-[3.75rem] max-w-md items-center justify-between gap-3 rounded-2xl px-4 transition hover:brightness-110 active:scale-[0.98]"
      >
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="text-xs font-semibold opacity-90">
            {count} {count === 1 ? "item" : "items"}
            {stores > 1 ? ` · ${stores} restaurants` : ""}
          </span>
          <span className="text-base font-extrabold tabular-nums">
            {formatPrice(data.total_paise)}
            <span className="ms-1.5 text-xs font-semibold opacity-90">· no extra charges</span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-[0.9375rem] font-extrabold">
          <ShoppingBag className="size-4" aria-hidden="true" /> View cart
        </span>
      </Link>
    </div>
  );
}
