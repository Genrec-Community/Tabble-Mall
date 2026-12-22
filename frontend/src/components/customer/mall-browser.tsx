"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowDownUp, Clock3, Flame, Heart, History, Leaf, Search, Store, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DishCard } from "@/components/customer/dish-card";
import { DishSheet } from "@/components/customer/dish-sheet";
import { FOOD_TYPE_LABELS, cuisines } from "@/components/customer/food-types";
import { DishImage, FoodMark, SectionHeading, Skeleton } from "@/components/customer/lux";
import { HeroWaves } from "@/components/hero";
import { OrderAgain } from "@/components/customer/order-again";
import { RestaurantCard, type StoreBadge } from "@/components/customer/restaurant-card";
import { StoreLogo } from "@/components/customer/store-logo";
import { useQuickAdd } from "@/components/customer/use-quick-add";
import { publicPublicItems, type PopularItemOut, type PublicItemOut, type PublicProductOut, type PublicStoreCardOut } from "@/lib/api";
import { unwrap } from "@/lib/api-error";
import { useFavourites } from "@/lib/customer/favourites";
import { formatPrice } from "@/lib/money";
import { cn } from "@/lib/utils";

const FAST_MINUTES = 15;
const RECENT_KEY = "mallt:recent-searches";

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function readRecent(): string[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveRecent(q: string): string[] {
  const next = [q, ...readRecent().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 6);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* blocked storage: recent searches just aren't remembered */
  }
  return next;
}

/** Restaurants whose name, description, cuisine or top dishes match every word typed, and the chosen cuisine. */
export function matchStores(stores: PublicStoreCardOut[], query: string, foodType: string | null): PublicStoreCardOut[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return stores.filter((s) => {
    if (foodType && !s.food_types.includes(foodType)) return false;
    const text = `${s.name} ${s.description ?? ""} ${cuisines(s.food_types)} ${(s.top_dishes ?? []).join(" ")}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

export type SortKey = "recommended" | "fastest" | "name";

/** Open restaurants first; then the chosen order. "Recommended" keeps the mall's own order. */
export function sortStores(stores: PublicStoreCardOut[], sort: SortKey, featuredFirst = false): PublicStoreCardOut[] {
  const index = new Map(stores.map((s, i) => [s.slug, i]));
  const rank = (s: PublicStoreCardOut) => (s.featured ? (s.featured_rank ?? 0) : Number.MAX_SAFE_INTEGER);
  return [...stores].sort((a, b) => {
    if (a.accepting_orders !== b.accepting_orders) return a.accepting_orders ? -1 : 1;
    if (featuredFirst && sort === "recommended" && rank(a) !== rank(b)) return rank(a) - rank(b);
    if (sort === "fastest") return (a.prep_minutes ?? 999) - (b.prep_minutes ?? 999);
    if (sort === "name") return a.name.localeCompare(b.name);
    return (index.get(a.slug) ?? 0) - (index.get(b.slug) ?? 0);
  });
}

/**
 * The mall home's client island (after Swiggy's and Zomato's home screens): one search for
 * restaurants and dishes with recent searches, quick filters, cuisine circles, "Order again",
 * "Popular in the mall", and the restaurant list with a sort. Typing shows matching restaurants
 * and dishes from every restaurant, each addable in place.
 */
export function MallBrowser({
  mallSlug,
  stores,
  popular = [],
  featured = NO_FEATURED,
  badges = {},
  offers,
  intro,
  art,
  delivery,
}: {
  /** The welcome beside the search: the mall's name and what is open. */
  intro: React.ReactNode;
  /** Its food photos. */
  art?: React.ReactNode;
  /** The way in to Delivery by Swiggy, when it is on. */
  delivery?: React.ReactNode;
  /** Today's offers, shown under the restaurant list (each restaurant's row already names its best one). */
  offers?: React.ReactNode;
  mallSlug: string;
  stores: PublicStoreCardOut[];
  popular?: PopularItemOut[];
  /** Stars and best offer per restaurant slug. */
  badges?: Record<string, StoreBadge>;
  /** Where paid featured spots show, as the owner switched them (rail row, top of the list). */
  featured?: FeaturedPlacement;
}) {
  const params = useSearchParams();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [vegOnly, setVegOnly] = useState(false);
  const [fastOnly, setFastOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [favOnly, setFavOnly] = useState(false);
  const [foodType, setFoodType] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("recommended");
  const [open, setOpen] = useState<PublicItemOut | null>(null);
  const { favourites } = useFavourites();
  const q = useDebounced(text.trim(), 250);
  const searching = q !== "" || vegOnly;
  const quick = useQuickAdd(mallSlug);

  // The tab bar's Search opens the home page with the search box ready to type in.
  useEffect(() => {
    if (params.get("search")) input.current?.focus();
  }, [params]);
  useEffect(() => {
    if (q.length >= 3) {
      const t = setTimeout(() => setRecent(saveRecent(q)), 1200); // they paused on it: remember it
      return () => clearTimeout(t);
    }
  }, [q]);

  const categories = useMemo(() => {
    // Each cuisine shows food from a restaurant known for it, with a photo no other tile uses yet.
    const out: { type: string; image: string | null }[] = [];
    const types = [...new Set(stores.flatMap((s) => s.food_types))];
    const used = new Set<string>();
    for (const t of types) {
      const serving = stores.filter((s) => s.food_types.includes(t)).sort((a, b) => a.food_types.indexOf(t) - b.food_types.indexOf(t));
      const photos = serving
        .flatMap((s) => [s.banner_url, ...popular.filter((p) => p.store_slug === s.slug).map((p) => p.product.image_url)])
        .filter((u): u is string => !!u);
      const image = photos.find((u) => !used.has(u)) ?? photos[0] ?? null;
      if (image) used.add(image);
      out.push({ type: t, image });
    }
    return out;
  }, [stores, popular]);

  const restaurants = useMemo(() => {
    let list = matchStores(stores, q, foodType);
    if (fastOnly) list = list.filter((s) => s.prep_minutes != null && s.prep_minutes <= FAST_MINUTES);
    if (openOnly) list = list.filter((s) => s.accepting_orders);
    if (favOnly) list = list.filter((s) => favourites.includes(s.slug));
    return sortStores(list, sort, featured.first);
  }, [stores, q, foodType, fastOnly, openOnly, favOnly, favourites, sort, featured.first]);
  const featuredStores = useMemo(
    () => stores.filter((s) => s.featured && s.accepting_orders).sort((a, b) => (a.featured_rank ?? 0) - (b.featured_rank ?? 0)),
    [stores],
  );

  const dishes = useQuery({
    queryKey: ["mall-items", mallSlug, q, vegOnly, foodType],
    queryFn: async () =>
      unwrap(
        await publicPublicItems({
          path: { mall_slug: mallSlug },
          query: { q: q || undefined, diet: vegOnly ? "veg" : undefined, food_type: (foodType as never) ?? undefined, limit: 60 },
        }),
      ),
    enabled: searching,
    staleTime: 30_000,
  });
  const list = useMemo(() => (searching ? (dishes.data?.items ?? []) : []), [dishes.data, searching]);
  const byProduct = useMemo(
    () => new Map(list.map((it) => [it.product.id, it] as const)),
    [list],
  );
  const onOpen = useCallback((p: PublicProductOut) => setOpen(byProduct.get(p.id) ?? null), [byProduct]);
  const { setQuantity } = quick;
  const loading = searching && dishes.isFetching && list.length === 0;
  const failed = searching && dishes.isError;
  const nothing = searching && !failed && !loading && list.length === 0 && restaurants.length === 0;
  const filtered = searching || !!foodType || fastOnly || openOnly || favOnly;
  const clearAll = () => {
    setText("");
    setVegOnly(false);
    setFastOnly(false);
    setOpenOnly(false);
    setFavOnly(false);
    setFoodType(null);
  };
  const shownPopular = popular.filter((p) => !vegOnly || p.product.diet === "veg");

  return (
    <>
      {/* The welcome: the page's own ground, so the food and the search lead, not a box around them. */}
      <section aria-label="Welcome" className="hero hero-band">
        <HeroWaves />
        <div className="mx-auto flex max-w-6xl items-center gap-2 overflow-visible px-4 pt-6 pb-6 sm:gap-10 sm:pt-12 sm:pb-14">
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-1">
              <div className="min-w-0 flex-1">{intro}</div>
              <div className="sm:hidden">{art}</div>
            </div>
        <div className="relative z-10 mt-5 sm:mt-8 sm:max-w-xl">
          <Search className="pointer-events-none absolute top-1/2 left-4.5 size-5 -translate-y-1/2 text-lux-orange" aria-hidden="true" />
          <input
            ref={input}
            type="search"
            aria-label="Search restaurants and dishes"
            placeholder="Search a dish or a restaurant"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={() => {
              setFocused(true);
              setRecent(readRecent());
            }}
            onBlur={() => setTimeout(() => setFocused(false), 150)}
            enterKeyHint="search"
            autoComplete="off"
            className="chip min-h-13 w-full rounded-2xl ps-12 pe-12 sm:min-h-15 text-base text-foreground transition placeholder:text-muted-foreground focus:border-primary focus-halo focus:outline-none [&::-webkit-search-cancel-button]:appearance-none"
          />
          {text !== "" && (
            <button
              type="button"
              onClick={() => {
                setText("");
                input.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute top-1/2 right-0 flex size-13 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
          {focused && text === "" && recent.length > 0 && (
            <div className="lux-glass absolute inset-x-0 top-full z-20 mt-2 rounded-2xl p-3 shadow-xl motion-safe:animate-[fade-in_150ms_ease-out]">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <History className="size-3.5" aria-hidden="true" /> Recent searches
              </p>
              <div className="flex flex-wrap gap-2">
                {recent.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setText(r)}
                    className="chip min-h-11 rounded-full px-3 text-sm"
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
          </div>
          <div className="hidden sm:block">{art}</div>
        </div>
      </section>
      <div className="mx-auto max-w-6xl space-y-6 px-4 pt-5 sm:space-y-9 sm:pt-8">
      {stores.length === 0 && <p className="text-muted-foreground">No stores are open here yet. Please check back soon.</p>}
      {categories.length > 1 && (
        <section aria-label="Cuisines">
          <ul className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:gap-4">
            {categories.map((c) => {
              const on = foodType === c.type;
              return (
                <li key={c.type} className="shrink-0 lg:min-w-28 lg:flex-1">
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setFoodType(on ? null : c.type)}
                    className={cn(
                      "lift group flex w-24 flex-col items-center gap-1.5 rounded-2xl p-1.5 pb-2 text-center lg:w-full lg:p-2 lg:pb-3",
                      on ? "bg-nav-pill" : "lux-card",
                    )}
                  >
                    <span className="block h-[3.75rem] w-full overflow-hidden rounded-xl bg-secondary lg:h-24">
                      {c.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={c.image} alt="" loading="lazy" decoding="async" className="zoom size-full object-cover" />
                      ) : (
                        <span className="lux-plate block size-full" />
                      )}
                    </span>
                    <span className="text-[0.8125rem] leading-tight font-semibold whitespace-nowrap">{FOOD_TYPE_LABELS[c.type] ?? c.type}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {stores.length > 0 && (
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          <label className="chip relative flex h-11 shrink-0 items-center gap-1.5 rounded-full ps-4 text-[0.8125rem] font-semibold">
            <ArrowDownUp className="size-3.5" aria-hidden="true" />
            <span className="sr-only">Sort restaurants</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="h-full appearance-none rounded-full bg-transparent pe-4 font-semibold">
              <option value="recommended">Recommended</option>
              <option value="fastest">Fastest first</option>
              <option value="name">A to Z</option>
            </select>
          </label>
          <FilterChip on={vegOnly} onClick={() => setVegOnly(!vegOnly)} icon={<Leaf className="size-3.5" />}>
            Veg only
          </FilterChip>
          <FilterChip on={fastOnly} onClick={() => setFastOnly(!fastOnly)} icon={<Clock3 className="size-3.5" />}>
            Under {FAST_MINUTES} min
          </FilterChip>
          <FilterChip on={openOnly} onClick={() => setOpenOnly(!openOnly)} icon={<Store className="size-3.5" />}>
            Open now
          </FilterChip>
          {favourites.length > 0 && (
            <FilterChip on={favOnly} onClick={() => setFavOnly(!favOnly)} icon={<Heart className="size-3.5" />}>
              Favourites
            </FilterChip>
          )}
        </div>
      )}

      {!filtered && <OrderAgain mallSlug={mallSlug} />}

      {nothing && (
        <div className="py-12 text-center">
          <p className="text-lg font-semibold">Nothing matches</p>
          <p className="mt-1 text-sm text-muted-foreground">Try another word, or clear the search and filters.</p>
          <button type="button" onClick={clearAll} className="mt-4 min-h-11 bg-action btn-motion rounded-full px-5 text-sm font-semibold text-primary-foreground">
            Clear all
          </button>
        </div>
      )}
      {failed && (
        <div role="alert" className="lux-card rounded-3xl p-4 text-center text-sm">
          <p>We couldn&apos;t search the dishes just now.</p>
          <button
            type="button"
            onClick={() => void dishes.refetch()}
            className="mt-2 min-h-11 bg-action btn-motion rounded-full px-5 font-semibold text-primary-foreground"
          >
            Try again
          </button>
        </div>
      )}

      {searching && (loading || list.length > 0) && (
        <section aria-label="Dishes" className="space-y-4">
          <SectionHeading>{q ? `Dishes for “${q}”` : "Dishes"}</SectionHeading>
          {loading ? (
            <div role="status" aria-label="Searching" className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="aspect-[3/4]" />
              ))}
            </div>
          ) : (
            <ul className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
              {list.map((it) => (
                <li key={it.product.id}>
                  <DishCard
                    product={it.product}
                    hint={it.store_name}
                    storeName={it.store_name}
                    canOrder={it.accepting_orders}
                    quantity={quick.quantities[it.product.id] ?? 0}
                    onOpen={onOpen}
                    onQuantity={setQuantity}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {!filtered && delivery}
      {!filtered && featured.rail && featuredStores.length > 0 && <FeaturedRail mallSlug={mallSlug} stores={featuredStores} />}

      {restaurants.length > 0 && (
        <section id="restaurants" aria-label="Restaurants" className="scroll-mt-20 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <SectionHeading>{filtered ? `Restaurants (${restaurants.length})` : "Restaurants"}</SectionHeading>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 sm:gap-x-5 sm:gap-y-7 lg:grid-cols-3">
            {restaurants.map((s, i) => (
              <li key={s.slug} className="motion-safe:animate-[rise-in_300ms_cubic-bezier(0.2,0,0.3,1)_both]" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                <RestaurantCard mallSlug={mallSlug} store={s} priority={i < 2} featuredTag={featured.first && !!s.featured} badge={badges[s.slug]} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {!filtered && offers}
      {!filtered && shownPopular.length > 0 && <PopularRail mallSlug={mallSlug} items={shownPopular} />}
      {!searching && filtered && restaurants.length === 0 && (
        <div className="py-8 text-center">
          <p className="text-muted-foreground">No restaurant matches these filters right now.</p>
          <button type="button" onClick={clearAll} className="mt-3 min-h-11 bg-action btn-motion rounded-full px-5 text-sm font-semibold text-primary-foreground">
            Clear filters
          </button>
        </div>
      )}
      {open && (
        <DishSheet mallSlug={mallSlug} product={open.product} hint={open.store_name} canOrder={open.accepting_orders} onClose={() => setOpen(null)} />
      )}
      </div>
    </>
  );
}

export type FeaturedPlacement = { rail: boolean; first: boolean };
const NO_FEATURED: FeaturedPlacement = { rail: false, first: false };

/** Paid featured spots, kept deliberately quiet (like Meesho's sponsored row): one slim row of
 * small logo chips with a muted label, so it never pushes the restaurant list out of view. */
function FeaturedRail({ mallSlug, stores }: { mallSlug: string; stores: PublicStoreCardOut[] }) {
  return (
    <section aria-label="Featured restaurants" className="space-y-2">
      <p className="text-[0.8125rem] font-medium text-muted-foreground ">Featured</p>
      <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {stores.slice(0, 6).map((s) => (
          <li key={s.slug} className="shrink-0">
            <Link
              href={`/m/${mallSlug}/s/${s.slug}`}
              className="chip flex max-w-56 items-center gap-2 rounded-full py-1 pr-3.5 pl-1 transition active:scale-[0.98]"
            >
              <StoreLogo name={s.name} logoUrl={s.logo_url} size="size-8" />
              <span className="min-w-0">
                <span className="block truncate text-[0.8125rem] leading-tight font-semibold">{s.name}</span>
                {s.food_types.length > 0 && <span className="block truncate text-[0.8125rem] text-muted-foreground">{cuisines(s.food_types)}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What people here order most, under the restaurant list: each opens its restaurant. The home page
 * stays a list of restaurants (owner's rule), so these are links, not add buttons. */
function PopularRail({ mallSlug, items }: { mallSlug: string; items: PopularItemOut[] }) {
  return (
    <section aria-label="Popular in the mall" className="space-y-3">
      <SectionHeading>
        <span className="inline-flex items-center gap-2">
          <Flame className="size-5 text-lux-orange" aria-hidden="true" /> Popular in the mall
        </span>
      </SectionHeading>
      <ul className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 sm:gap-4">
        {items.map((it, i) => (
          <li key={it.product.id} className="w-44 shrink-0 snap-start sm:w-56">
            <Link href={`/m/${mallSlug}/s/${it.store_slug}`} className="lift relative block aspect-[4/5] overflow-hidden rounded-3xl shadow-md">
              <DishImage name={it.product.name} imageUrl={it.product.image_url} hint={it.store_name} className="zoom absolute inset-0 aspect-auto size-full" />
              <span aria-hidden="true" className="photo-scrim absolute inset-0" />
              {i < 3 && it.orders > 0 && (
                <span className="bg-nav-pill absolute top-3 left-3 rounded-full px-2.5 py-1 text-[0.8125rem] leading-none font-semibold">#{i + 1} here</span>
              )}
              <span className="on-photo absolute inset-x-0 bottom-0 space-y-0.5 p-3.5">
                <span className="flex items-center gap-1.5 leading-tight font-semibold">
                  <FoodMark diet={it.product.diet} size={13} />
                  <span className="line-clamp-1">{it.product.name}</span>
                </span>
                <span className="block truncate text-[0.8125rem] opacity-90">{it.store_name}</span>
                <span className="block text-sm font-semibold">
                  {it.product.variants.length > 1 ? "From " : ""}
                  {formatPrice(Math.min(...it.product.variants.map((v) => v.price_paise)))}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function FilterChip({ on, onClick, icon, children }: { on: boolean; onClick: () => void; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-[0.8125rem] font-semibold transition-colors active:scale-95",
        on ? "bg-action shadow-gold text-primary-foreground" : "chip text-foreground",
      )}
    >
      {icon && <span aria-hidden="true">{icon}</span>}
      {children}
    </button>
  );
}
