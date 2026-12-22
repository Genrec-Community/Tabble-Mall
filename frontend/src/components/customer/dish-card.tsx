"use client";

import { memo } from "react";
import { AddPill, DishImage, FoodMark, QuickAdd } from "@/components/customer/lux";
import { needsChoice } from "@/components/customer/use-quick-add";
import type { PublicProductOut } from "@/lib/api";
import { formatPrice } from "@/lib/money";
import { cn } from "@/lib/utils";

const REASON = { sold_out: "Sold out", not_now: "Not available now" } as const;

/**
 * A dish. `row` (the menu list, the layout Indian diners know from Swiggy and Zomato): the mark,
 * name, price and two lines of description on the left, the photo on the right with the ADD
 * pill sitting on its lower edge. `tile` (horizontal strips): photo on top, details below.
 * Tapping the body opens the dish's sheet; ADD adds in one tap unless a size or add-on must be
 * chosen, when it opens the sheet too.
 */
export const DishCard = memo(function DishCard({
  product,
  hint,
  canOrder,
  closedLabel = "Store not taking orders",
  storeName,
  quantity,
  onOpen,
  onQuantity,
  layout = "row",
  bestseller = false,
}: {
  product: PublicProductOut;
  /** `row` for menu lists, `tile` for horizontal strips. */
  layout?: "row" | "tile";
  /** An honest "most ordered" label (it lifts orders for that dish; see the design research). */
  bestseller?: boolean;
  /** Section or store name: picks the plate's glyph when there is no photo. */
  hint: string;
  canOrder: boolean;
  closedLabel?: string;
  /** On the mall page, where dishes from many stores sit together: names the store in the add
   * button's label ("Add Cheese Burger from Burger Hub"). */
  storeName?: string;
  quantity: number;
  onOpen: (product: PublicProductOut) => void;
  onQuantity: (product: PublicProductOut, next: number) => void;
}) {
  const from = Math.min(...product.variants.map((v) => v.price_paise));
  const blocked = !canOrder || !product.available;
  const veil = !canOrder
    ? closedLabel
    : product.unavailable_reason
      ? REASON[product.unavailable_reason]
      : !product.available
        ? REASON.not_now
        : null;
  const choice = needsChoice(product);
  const addName = storeName ? `${product.name} from ${storeName}` : product.name;
  // A dish with choices asks for them on every add; taking one off needs no sheet.
  const onAdd = (next: number) => (choice && next > quantity ? onOpen(product) : onQuantity(product, next));
  if (layout === "row") {
    return (
      <div className="relative flex w-full gap-4 py-5">
        <button
          type="button"
          onClick={() => onOpen(product)}
          aria-label={`${product.name}, details`}
          className="flex min-w-0 flex-1 cursor-pointer flex-col items-start gap-1 text-left active:opacity-80"
        >
          <span className="flex items-center gap-2">
            <FoodMark diet={product.diet} size={14} />
            {bestseller && <span className="text-[0.8125rem] font-semibold text-tag ">★ Bestseller</span>}
          </span>
          <span className="line-clamp-2 font-display text-base leading-snug font-semibold sm:text-lg">{product.name}</span>
          {storeName && <span className="truncate text-xs font-semibold text-lux-orange">{storeName}</span>}
          <span className={cn("text-[0.9375rem] font-semibold tabular-nums", blocked && "opacity-60")}>
            {product.variants.length > 1 ? "From " : ""}
            {formatPrice(from)}
          </span>
          {product.description && (
            <span className="mt-1 line-clamp-2 text-[0.8125rem] leading-snug text-muted-foreground sm:text-sm">{product.description}</span>
          )}
          {veil && <span className="mt-1 text-xs font-semibold text-destructive">{veil}</span>}
        </button>
        <div className={cn("relative w-32 shrink-0 sm:w-36", choice ? "pb-10" : "pb-4")}>
          <button type="button" onClick={() => onOpen(product)} tabIndex={-1} aria-hidden="true" className="block w-full cursor-pointer">
            <DishImage name={product.name} imageUrl={product.image_url} hint={hint} className={cn("rounded-2xl", blocked && "grayscale-[60%]")} />
          </button>
          <div className={cn("absolute inset-x-0 flex justify-center", choice ? "bottom-6" : "bottom-0")}>
            <AddPill name={addName} quantity={quantity} disabled={blocked} onChange={onAdd} />
          </div>
          {choice && <span className="absolute inset-x-0 bottom-0 text-center text-[0.8125rem] text-muted-foreground">Customisable</span>}
        </div>
      </div>
    );
  }
  return (
    <div className="lux-card group relative flex h-full w-full flex-col overflow-hidden rounded-[1.25rem] text-left">
      <button
        type="button"
        onClick={() => onOpen(product)}
        aria-label={`${product.name}, details`}
        className="flex w-full cursor-pointer flex-col text-left active:opacity-90"
      >
        <span className="relative block">
          <DishImage
            name={product.name}
            imageUrl={product.image_url}
            hint={hint}
          />
          {veil && (
            <span className="absolute inset-0 flex items-center justify-center bg-card/80">
              <span className="rounded-full border border-primary/45 px-3 py-1 text-center text-[0.8125rem] font-semibold text-muted-foreground ">
                {veil}
              </span>
            </span>
          )}
        </span>
        <span className="mt-3 flex flex-col gap-1 px-3.5">
          <span className="relative line-clamp-3 text-base leading-snug font-semibold">
            <span className="me-1.5 inline-flex align-[-0.1em]">
              <FoodMark diet={product.diet} size={13} />
            </span>
            {product.name}
          </span>
          {storeName && (
            <span className="truncate text-xs font-medium text-lux-orange">
              {storeName}
            </span>
          )}
          {product.description && (
            <span className="line-clamp-2 text-xs leading-snug text-muted-foreground">
              {product.description}
            </span>
          )}
        </span>
      </button>
      <div className="mt-auto flex min-h-14 flex-wrap items-end justify-between gap-x-2 gap-y-2 px-3.5 pt-2 pb-3.5">
        <span
          className={cn(
            "min-w-0 text-sm font-semibold text-lux-orange",
            blocked && "opacity-60",
          )}
        >
          {product.variants.length > 1 ? "From " : ""}
          {formatPrice(from)}
          {choice && (
            <span className="block text-[0.8125rem] font-normal text-muted-foreground">
              Customisable
            </span>
          )}
        </span>
        <QuickAdd name={addName} quantity={quantity} disabled={blocked} onChange={onAdd} />
      </div>
    </div>
  );
});
