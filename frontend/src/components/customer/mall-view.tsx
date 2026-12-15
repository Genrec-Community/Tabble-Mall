import { HeroWaves } from "@/components/hero";
import type { MallRatingsOut, PopularItemOut, PublicMallOut, PublicOffersOut, PublicStoreCardOut } from "@/lib/api";
import { OffersStrip } from "@/components/customer/offers-strip";
import { bestOffer, offerHeadline } from "@/lib/offers";
import { SwiggyEntry } from "@/components/customer/swiggy-entry";
import { MallBrowser, type FeaturedPlacement } from "@/components/customer/mall-browser";
import type { StoreBadge } from "@/components/customer/restaurant-card";

export { FOOD_TYPE_LABELS } from "@/components/customer/food-types";

/** Every store of the mall in the mall's order, with its public card (a store without one yet
 * still shows, as open). */
export function storeCards(
  mall: PublicMallOut,
  cards: PublicStoreCardOut[],
): PublicStoreCardOut[] {
  const bySlug = new Map(cards.map((c) => [c.slug, c]));
  return mall.stores.map(
    (s) =>
      bySlug.get(s.slug) ?? {
        slug: s.slug,
        name: s.name,
        description: s.description,
        food_types: [],
        logo_url: null,
        banner_url: null,
        accepting_orders: true,
        pickup_point: null,
        prep_minutes: null,
        top_dishes: [],
      },
  );
}

/** What a customer sees after scanning the mall's QR code: the mall, then its restaurants. A
 * restaurant opens its menu; the search finds restaurants and dishes. */
export function MallView({
  mall,
  stores,
  popular = [],
  featured,
  offers,
  ratings,
  delivery = false,
}: {
  mall: PublicMallOut;
  stores: PublicStoreCardOut[];
  popular?: PopularItemOut[];
  featured?: FeaturedPlacement;
  offers?: PublicOffersOut;
  ratings?: MallRatingsOut;
  /** The owner's "Delivery by Swiggy" switch. */
  delivery?: boolean;
}) {
  const list = storeCards(mall, stores);
  const badges = storeBadges(offers, ratings);
  const open = list.filter((s) => s.accepting_orders).length;
  const photo = list.find((s) => s.banner_url)?.banner_url;
  return (
    <main className="mx-auto w-full max-w-6xl space-y-4 px-4 pt-3 pb-4 sm:space-y-5 sm:pt-5">
      {/* A short welcome, so the search and the restaurants are on the first screen of a phone. */}
      <header className="hero gilt rounded-3xl">
        <HeroWaves />
        <div className="flex items-center gap-4 px-5 py-5 sm:gap-10 sm:px-10 sm:py-9">
          <div className="min-w-0 flex-1">
            <p className="text-[0.8125rem] font-semibold text-brand-text sm:text-sm">One cart · one payment</p>
            <h1 className="font-display mt-1 text-[1.75rem] leading-[1.1] font-bold sm:mt-2 sm:text-[3.25rem] sm:leading-[1.05]">{mall.name}</h1>
            <p className="hero-soft mt-1.5 text-sm sm:mt-3 sm:text-base">
              {mall.city ? `${mall.city} · ` : ""}
              {list.length} {list.length === 1 ? "restaurant" : "restaurants"}
              {list.length > 0 && `, ${open} taking orders now`}
            </p>
          </div>
          {photo && (
            // eslint-disable-next-line @next/next/no-img-element -- a store's own banner from the CDN
            <img src={photo} alt="" className="photo-ring me-1 size-20 shrink-0 rounded-full object-cover sm:me-6 sm:size-52" />
          )}
        </div>
      </header>
      {delivery && list.length > 0 && <SwiggyEntry mallSlug={mall.slug} />}
      {list.length === 0 ? (
        <p className="text-muted-foreground">
          No stores are open here yet. Please check back soon.
        </p>
      ) : (
        <>
          <MallBrowser
            mallSlug={mall.slug}
            stores={list}
            popular={popular}
            featured={featured}
            badges={badges}
            offers={offers && <OffersStrip mallSlug={mall.slug} data={offers} />}
          />
        </>
      )}
    </main>
  );
}

/** Per restaurant: its stars and its best offer, for the small badges on its card. */
export function storeBadges(offers?: PublicOffersOut, ratings?: MallRatingsOut): Record<string, StoreBadge> {
  const out: Record<string, StoreBadge> = {};
  for (const [slug, r] of Object.entries(ratings?.stores ?? {})) out[slug] = { rating: r };
  const bySlug = new Map<string, PublicOffersOut["offers"]>();
  for (const o of offers?.offers ?? []) bySlug.set(o.store_slug, [...(bySlug.get(o.store_slug) ?? []), o]);
  for (const [slug, list] of bySlug) {
    const best = bestOffer(list);
    if (best) out[slug] = { ...out[slug], offer: offerHeadline(best) };
  }
  return out;
}
