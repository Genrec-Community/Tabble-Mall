"use client";

import Link from "next/link";
import { BadgePercent, Clock, Heart, MapPin, Star } from "lucide-react";
import { StoreLogo } from "@/components/customer/store-logo";
import type { PublicStoreCardOut } from "@/lib/api";
import { useFavourites } from "@/lib/customer/favourites";
import { cn } from "@/lib/utils";

import { cuisines } from "@/components/customer/food-types";

export { FOOD_TYPE_LABELS, cuisines } from "@/components/customer/food-types";

/** What customers think of a restaurant and its best offer, shown small on its card. */
export type StoreBadge = { rating?: { average: number; count: number }; offer?: string };

/**
 * A restaurant on the mall's home page (after Swiggy's and Zomato's listing cards): a big photo,
 * a live "ready in" badge, the logo, cuisines, its best-known dishes and where to collect. The
 * heart keeps it in the customer's favourites on this device.
 */
export function RestaurantCard({
  mallSlug,
  store,
  priority = false,
  featuredTag = false,
  badge,
}: {
  mallSlug: string;
  store: PublicStoreCardOut;
  priority?: boolean;
  /** A small, muted "Featured" label for a store that paid to be listed first. */
  featuredTag?: boolean;
  badge?: StoreBadge;
}) {
  const open = store.accepting_orders;
  const { isFavourite, toggle } = useFavourites();
  const fav = isFavourite(store.slug);
  return (
    <div className="group relative h-full">
      <Link
        href={`/m/${mallSlug}/s/${store.slug}`}
        className="lux-card flex h-full flex-col overflow-hidden rounded-3xl transition-[border-color,transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[0_14px_30px_-12px_rgb(60_40_20/0.25)] active:scale-[0.99]"
      >
        <span className="relative block aspect-[16/9] w-full overflow-hidden bg-secondary">
          {store.banner_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={store.banner_url}
              alt=""
              loading={priority ? "eager" : "lazy"}
              fetchPriority={priority ? "high" : "auto"}
              decoding="async"
              className={cn(
                "size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]",
                !open && "grayscale",
              )}
            />
          ) : (
            <span aria-hidden="true" className="lux-plate block size-full" />
          )}
          <span aria-hidden="true" className="lux-photo-fade pointer-events-none absolute inset-0" />
          {open ? (
            store.prep_minutes != null && (
              <span className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-foreground shadow-sm">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-status-ready" />
                Ready in ~{store.prep_minutes} min
              </span>
            )
          ) : (
            <span className="absolute top-3 left-3 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-muted-foreground shadow-sm">
              Not taking orders
            </span>
          )}
        </span>
        <span className="relative z-10 -mt-8 flex items-end gap-3 px-4">
          <StoreLogo name={store.name} logoUrl={store.logo_url} size="size-14" />
          <span className="min-w-0 pb-1">
            <span className="block text-lg leading-tight font-bold">{store.name}</span>
            {featuredTag && <span className="block text-[0.625rem] font-medium tracking-[0.14em] text-muted-foreground uppercase">Featured</span>}
          </span>
        </span>
        <span className="flex flex-1 flex-col gap-1 px-4 pt-2 pb-4">
          {(store.food_types.length > 0 || badge?.rating) && (
            <span className="flex items-center gap-2 text-xs font-semibold">
              {badge?.rating && (
                <span
                  className="flex items-center gap-0.5 rounded-md bg-status-ready/15 px-1.5 py-0.5 text-status-ready"
                  aria-label={`Rated ${badge.rating.average.toFixed(1)} out of 5 by ${badge.rating.count} ${badge.rating.count === 1 ? "customer" : "customers"}`}
                >
                  <Star className="size-3 fill-current" aria-hidden="true" />
                  {badge.rating.average.toFixed(1)}
                </span>
              )}
              {store.food_types.length > 0 && <span className="text-lux-orange">{cuisines(store.food_types)}</span>}
            </span>
          )}
          {badge?.offer && (
            <span className="flex items-center gap-1 text-xs font-semibold text-gold">
              <BadgePercent className="size-3.5" aria-hidden="true" /> {badge.offer}
            </span>
          )}
          {store.top_dishes.length > 0 ? (
            <span className="line-clamp-1 text-sm text-muted-foreground">{store.top_dishes.join(", ")}</span>
          ) : (
            store.description && <span className="line-clamp-2 text-sm text-muted-foreground">{store.description}</span>
          )}
          {store.pickup_point && (
            <span className="mt-auto flex items-center gap-1 pt-1 text-xs text-muted-foreground">
              <MapPin className="size-3.5" aria-hidden="true" /> {store.pickup_point}
            </span>
          )}
          {!open && (
            <span className="mt-auto flex items-center gap-1 pt-1 text-xs text-muted-foreground">
              <Clock className="size-3.5" aria-hidden="true" /> You can still look at the menu
            </span>
          )}
        </span>
      </Link>
      <button
        type="button"
        onClick={() => toggle(store.slug)}
        aria-pressed={fav}
        aria-label={fav ? `Remove ${store.name} from favourites` : `Add ${store.name} to favourites`}
        className="absolute top-2 right-2 z-20 flex size-11 items-center justify-center rounded-full bg-white/95 shadow-sm transition active:scale-90"
      >
        <Heart className={cn("size-5 transition-colors", fav ? "fill-destructive text-destructive" : "text-foreground")} aria-hidden="true" />
      </button>
    </div>
  );
}
