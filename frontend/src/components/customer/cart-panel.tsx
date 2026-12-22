"use client";

import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { LUX_PRIMARY, withVariant } from "@/components/customer/lux";
import { useCartSummary } from "@/components/customer/use-quick-add";
import { useCart } from "@/lib/customer/use-cart";
import { formatPrice } from "@/lib/money";
import { cn } from "@/lib/utils";

/** The cart beside a restaurant's menu on a wide screen, filling up as dishes are added. A phone
 * has the cart bar instead. */
export function CartPanel({ mallSlug }: { mallSlug: string }) {
  const cart = useCart(mallSlug);
  const { count, totalPaise } = useCartSummary(mallSlug);
  const stores = count > 0 ? (cart.data?.stores ?? []) : [];
  return (
    <aside aria-label="Your order" className="lux-card sticky top-24 hidden rounded-3xl p-5 lg:block">
      <h2 className="font-display text-lg font-semibold">Your order</h2>
      {count === 0 ? (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <span className="well flex size-16 items-center justify-center rounded-full">
            <ShoppingBag className="size-7" aria-hidden="true" />
          </span>
          <p className="text-sm text-muted-foreground">Add dishes from any restaurant here. You pay once for all of them.</p>
        </div>
      ) : (
        <>
          <div className="-mx-1 mt-3 max-h-[45vh] space-y-4 overflow-y-auto px-1">
            {stores.map((s) => (
              <div key={s.store_slug}>
                <p className="text-[0.8125rem] font-semibold text-brand-text">{s.store_name}</p>
                <ul className="mt-1 space-y-1.5 text-sm">
                  {s.lines.map((l) => (
                    <li key={l.id} className="flex gap-2">
                      <span className="num w-6 shrink-0 text-muted-foreground">{l.quantity}×</span>
                      <span className="min-w-0 flex-1">{withVariant(l.product_name, l.variant_name)}</span>
                      <span className="num font-medium">{formatPrice(l.line_total_paise)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-4 flex items-baseline justify-between border-t border-border pt-4 font-semibold">
            To pay <span className="num font-display text-xl">{formatPrice(totalPaise)}</span>
          </p>
          <p className="text-[0.8125rem] text-muted-foreground">No extra charges.</p>
          <Link href={`/m/${mallSlug}/cart`} className={cn(LUX_PRIMARY, "btn-motion mt-4 flex min-h-12 items-center justify-center")}>
            View cart
          </Link>
        </>
      )}
    </aside>
  );
}
