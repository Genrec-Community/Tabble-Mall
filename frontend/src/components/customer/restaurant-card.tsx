"use client";

import Link from "next/link";
import { Clock, Heart, MapPin, Star } from "lucide-react";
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
          a wider screen gets a tall photo with the details under it. */}
      <Link
        href={`/m/${mallSlug}/s/${store.slug}`}
        className="lux-card lift flex h-full gap-3.5 rounded-3xl p-2.5 sm:flex-col sm:gap-0 sm:p-3"
      >
        <span className="relative block min-h-32 w-32 shrink-0 overflow-hidden rounded-2xl bg-secondary sm:aspect-[3/2] sm:w-full">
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
              <StoreLogo name={store.name} logoUrl={store.logo_url} size="size-16" />
            </span>
          )}
          {badge?.offer && (
            <>
              <span aria-hidden="true" className="photo-scrim absolute inset-0" />
              <span className="on-photo font-display absolute inset-x-0 bottom-0 truncate p-2.5 text-sm font-bold sm:p-4 sm:text-xl">{badge.offer}</span>
            </>
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col justify-center gap-1 py-1 pe-1 sm:justify-start sm:px-2 sm:pt-4 sm:pb-2">
          <span className="flex items-start justify-between gap-2">
            <span className="min-w-0">
              <span className="font-display block text-base leading-tight font-semibold sm:text-lg">{store.name}</span>
              {featuredTag && <span className="block text-[0.8125rem] font-medium text-muted-foreground">Featured</span>}
            </span>
            {badge?.rating && (
              <span
                className="num flex shrink-0 items-center gap-1 rounded-lg bg-status-ready/15 px-1.5 py-0.5 text-[0.8125rem] font-semibold text-status-ready"
                aria-label={`Rated ${badge.rating.average.toFixed(1)} out of 5 by ${badge.rating.count} ${badge.rating.count === 1 ? "customer" : "customers"}`}
              >
                <Star className="size-3 fill-current" aria-hidden="true" />
                {badge.rating.average.toFixed(1)}
              </span>
            )}
          </span>
          {store.food_types.length > 0 && <span className="truncate text-[0.8125rem] font-medium text-foreground/80 sm:text-sm">{cuisines(store.food_types)}</span>}
          {store.top_dishes.length > 0 ? (
            <span className="line-clamp-1 text-[0.8125rem] text-muted-foreground sm:text-sm">{store.top_dishes.join(", ")}</span>
          ) : (
            store.description && <span className="line-clamp-2 text-[0.8125rem] text-muted-foreground sm:text-sm">{store.description}</span>
          )}
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[0.8125rem] text-muted-foreground sm:mt-auto sm:pt-2">
            {open ? (
              store.prep_minutes != null && (
                <span className="flex items-center gap-1.5 font-semibold text-foreground">
                  <span aria-hidden="true" className="size-2 rounded-full bg-status-ready" />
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
        className="absolute top-2.5 left-24 z-20 flex size-11 items-center justify-center active:scale-90 sm:top-4 sm:right-4 sm:left-auto motion-safe:transition-transform"
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-card/95 shadow-sm sm:size-10">
          <Heart className={cn("size-4 transition-colors sm:size-5", fav ? "fill-destructive text-destructive" : "text-foreground")} aria-hidden="true" />
        </span>
      </button>
    </div>
  );
}
