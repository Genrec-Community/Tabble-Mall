import { Store, Ticket, Wallet } from "lucide-react";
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
  const photos = heroPhotos(list, popular);
  return (
    <main className="w-full pb-4">
      <MallBrowser
        mallSlug={mall.slug}
        stores={list}
        popular={popular}
        featured={featured}
        badges={badges}
        offers={offers && <OffersStrip mallSlug={mall.slug} data={offers} />}
        intro={
          <>
            <h1 className="font-display text-[1.625rem] leading-[1.12] font-bold tracking-tight text-balance sm:text-5xl lg:text-[3.5rem] lg:leading-[1.05]">
              Hungry at {mall.name}?{" "}
              <span className="block text-brand-text">One cart, one payment.</span>
            </h1>
            <p className="hero-soft mt-2 text-sm sm:mt-4 sm:text-lg">
              {mall.city ? `${mall.city} · ` : ""}
              {list.length} {list.length === 1 ? "restaurant" : "restaurants"}
              {list.length > 0 && `, ${open} taking orders now`}
            </p>
          </>
        }
        art={photos.length > 0 && <HeroPlates photos={photos} />}
        delivery={delivery && list.length > 0 && <SwiggyEntry mallSlug={mall.slug} />}
      />
      {list.length > 0 && <HowItWorks />}
    </main>
  );
}

/** Up to three different food photos for the welcome: restaurants first, then popular dishes. */
function heroPhotos(stores: PublicStoreCardOut[], popular: PopularItemOut[]): string[] {
  const all = [...stores.map((s) => s.banner_url), ...popular.map((p) => p.product.image_url)];
  return [...new Set(all.filter((u): u is string => !!u))].slice(0, 3);
}

/** One big plate running off the edge of the page, with two smaller ones on a wide screen. */
function HeroPlates({ photos }: { photos: string[] }) {
  const [big, ...small] = photos;
  return (
    <div aria-hidden="true" className="relative size-32 shrink-0 self-start sm:size-72 lg:size-[21rem]">
      {/* eslint-disable-next-line @next/next/no-img-element -- a store's own photo from the CDN */}
      <img src={big} alt="" fetchPriority="high" className="photo-ring absolute -top-1 -right-9 size-36 max-w-none rounded-full object-cover sm:-top-2 sm:right-0 sm:size-72 lg:size-[21rem]" />
      {small.map((src, i) => (
        // eslint-disable-next-line @next/next/no-img-element -- a store's own photo from the CDN
        <img
          key={src}
          src={src}
          alt=""
          className={
            i === 0
              ? "photo-ring absolute -bottom-6 -left-14 hidden size-32 rounded-full object-cover lg:block"
              : "photo-ring absolute -top-1 -left-10 hidden size-20 rounded-full object-cover lg:block"
          }
        />
      ))}
    </div>
  );
}

const STEPS = [
  { icon: Store, title: "Pick from any restaurant", text: "Everything goes in the same basket." },
  { icon: Wallet, title: "Pay once", text: "One payment, no extra charges." },
  { icon: Ticket, title: "Collect with one code", text: "We tell you when each counter is ready." },
];

function HowItWorks() {
  return (
    <section aria-label="How it works" className="mx-auto mt-10 max-w-6xl px-4">
      <ol className="surface grid gap-5 rounded-3xl p-5 sm:grid-cols-3 sm:gap-8 sm:p-8">
        {STEPS.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex items-center gap-4">
            <span className="well flex size-12 shrink-0 items-center justify-center rounded-full">
              <Icon className="size-5" aria-hidden="true" />
            </span>
            <span>
              <span className="font-display block font-semibold">{title}</span>
              <span className="block text-sm text-muted-foreground">{text}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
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
