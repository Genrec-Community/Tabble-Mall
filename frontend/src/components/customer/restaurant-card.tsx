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
 * A restaurant on the mall's home page: its photo, name, cuisines, best-known dishes, best offer,
 * how soon food is ready and where to collect. The heart keeps it in the customer's favourites
 * on this device.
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
      {/* A phone gets a short row (photo left, details right) so several restaurants fit one screen;
          a wider screen gets the tall photo card. */}
      <Link href={`/m/${mallSlug}/s/${store.slug}`} className="lux-card lift flex h-full overflow-hidden rounded-3xl sm:flex-col">
        <span className="relative block w-28 shrink-0 overflow-hidden bg-secondary sm:aspect-[16/9] sm:w-full">
          {store.banner_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={store.banner_url}
              alt=""
              loading={priority ? "eager" : "lazy"}
              fetchPriority={priority ? "high" : "auto"}
              decoding="async"
              className={cn("zoom absolute inset-0 size-full object-cover", !open && "grayscale")}
            />
          ) : (
            <span aria-hidden="true" className="lux-plate absolute inset-0 flex items-center justify-center">
              <StoreLogo name={store.name} logoUrl={store.logo_url} size="size-14" />
            </span>
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1 py-3 ps-3.5 pe-12 sm:px-4 sm:pt-0 sm:pb-4">
          <span className="flex items-end gap-3 sm:relative sm:z-10 sm:-mt-8">
            <span className="hidden sm:block">
              <StoreLogo name={store.name} logoUrl={store.logo_url} size="size-14" />
            </span>
            <span className="min-w-0 sm:pb-1">
              <span className="block text-base leading-tight font-semibold sm:text-lg">{store.name}</span>
              {featuredTag && <span className="block text-[0.8125rem] font-medium text-muted-foreground">Featured</span>}
            </span>
          </span>
          {(store.food_types.length > 0 || badge?.rating) && (
            <span className="flex items-center gap-2 text-xs font-semibold sm:pt-1">
              {badge?.rating && (
                <span
                  className="flex items-center gap-0.5 rounded-md bg-status-ready/15 px-1.5 py-0.5 text-status-ready"
                  aria-label={`Rated ${badge.rating.average.toFixed(1)} out of 5 by ${badge.rating.count} ${badge.rating.count === 1 ? "customer" : "customers"}`}
                >
                  <Star className="size-3 fill-current" aria-hidden="true" />
                  {badge.rating.average.toFixed(1)}
                </span>
              )}
              {store.food_types.length > 0 && <span className="truncate text-lux-orange">{cuisines(store.food_types)}</span>}
            </span>
          )}
          {store.top_dishes.length > 0 ? (
            <span className="line-clamp-1 text-[0.8125rem] text-muted-foreground sm:text-sm">{store.top_dishes.join(", ")}</span>
          ) : (
            store.description && <span className="line-clamp-2 text-[0.8125rem] text-muted-foreground sm:text-sm">{store.description}</span>
          )}
          {badge?.offer && (
            <span className="flex items-center gap-1 text-xs font-semibold text-gold">
              <BadgePercent className="size-3.5 shrink-0" aria-hidden="true" /> <span className="truncate">{badge.offer}</span>
            </span>
          )}
          <span className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-1 text-xs text-muted-foreground">
            {open ? (
              store.prep_minutes != null && (
                <span className="flex items-center gap-1.5 font-semibold text-foreground">
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-status-ready" />
                  Ready in ~{store.prep_minutes} min
                </span>
              )
            ) : (
              <span className="flex items-center gap-1 font-semibold">
                <Clock className="size-3.5" aria-hidden="true" /> Not taking orders
              </span>
            )}
            {store.pickup_point && (
              <span className="flex min-w-0 items-center gap-1">
                <MapPin className="size-3.5 shrink-0" aria-hidden="true" /> <span className="truncate">{store.pickup_point}</span>
              </span>
            )}
          </span>
        </span>
      </Link>
      <button
        type="button"
        onClick={() => toggle(store.slug)}
        aria-pressed={fav}
        aria-label={fav ? `Remove ${store.name} from favourites` : `Add ${store.name} to favourites`}
        className="absolute top-1 right-1 z-20 flex size-11 items-center justify-center rounded-full transition active:scale-90 sm:top-2 sm:right-2 sm:bg-card/95 sm:shadow-sm"
      >
        <Heart className={cn("size-5 transition-colors", fav ? "fill-destructive text-destructive" : "text-foreground")} aria-hidden="true" />
      </button>
    </div>
  );
}
