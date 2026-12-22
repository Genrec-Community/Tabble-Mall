import Link from "next/link";
import { BadgePercent, Layers } from "lucide-react";
import type { PublicOffersOut } from "@/lib/api";
import { SectionHeading } from "@/components/customer/lux";
import { describeOffer, offerHeadline, rupees } from "@/lib/offers";
import { cn } from "@/lib/utils";

/**
 * A quiet, swipeable row of what is on offer in the mall right now: mall-wide combos first, then
 * each restaurant's offers. Each chip opens the restaurant (combos are applied in the cart by
 * themselves, so they only explain what to add).
 */
export function OffersStrip({ mallSlug, data }: { mallSlug: string; data: PublicOffersOut }) {
  const combos = data.combos;
  const offers = data.offers;
  if (combos.length === 0 && offers.length === 0) return null;
  return (
    <section aria-label="Offers today" className="space-y-3 sm:space-y-4">
      <SectionHeading>Offers today</SectionHeading>
      <ul className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-4 sm:gap-4">
        {combos.map((c) => (
          <li key={c.id} className="flex snap-start">
            <div className="tile-3 flex w-72 flex-col gap-1 rounded-3xl p-5">
              <span className="flex items-center gap-1.5 text-[0.8125rem] font-semibold opacity-90">
                <Layers className="size-4" aria-hidden="true" /> Combo · {c.name}
              </span>
              <span className="font-display text-[1.75rem] leading-tight font-bold">
                {rupees(c.price_paise)} <s className="text-base font-medium opacity-75">{rupees(c.regular_price_paise)}</s>
              </span>
              <span className="mt-auto line-clamp-2 pt-2 text-[0.8125rem] opacity-90">
                {c.items.map((i) => (i.quantity > 1 ? `${i.quantity} × ${i.product_name}` : i.product_name)).join(" + ")}
              </span>
            </div>
          </li>
        ))}
        {offers.map((o, i) => (
          <li key={o.id} className="flex snap-start">
            <Link href={`/m/${mallSlug}/s/${o.store_slug}`} className={cn("lift flex w-72 flex-col gap-1 rounded-3xl p-5", i % 2 ? "tile-2" : "tile-1")}>
              <span className="flex items-center gap-1.5 text-[0.8125rem] font-semibold opacity-90">
                <BadgePercent className="size-4" aria-hidden="true" /> {o.store_name}
              </span>
              <span className="font-display text-[1.75rem] leading-tight font-bold">{offerHeadline(o)}</span>
              <span className="mt-auto pt-2 text-[0.8125rem]">
                <span className="block font-semibold">{o.title}</span>
                <span className="line-clamp-1 opacity-90">{describeOffer(o)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
