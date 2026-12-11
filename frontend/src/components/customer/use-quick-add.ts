"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { cartQueryKey, useCart } from "@/lib/customer/use-cart";
import { cartAddLine, cartUpdateLine, type CartOut, type PublicProductOut } from "@/lib/api";
import { ApiError, unwrap } from "@/lib/api-error";
import { useCustomerSession } from "@/lib/auth/customer-session";
import { QuickCart, cartQuantities, hasMixedChoices } from "@/lib/customer/quick-cart";

export { cartQuantities } from "@/lib/customer/quick-cart";

/** A dish that needs a choice (a size or an add-on) goes through the sheet; the rest add in one tap. */
export function needsChoice(p: PublicProductOut): boolean {
  return p.variants.length > 1 || p.option_groups.length > 0;
}

// One QuickCart per mall and browser tab, shared by every card, the cart bar and the badges.
const carts = new WeakMap<QueryClient, Map<string, QuickCart>>();

function quickCartFor(queryClient: QueryClient, mallSlug: string): QuickCart {
  let byMall = carts.get(queryClient);
  if (!byMall) carts.set(queryClient, (byMall = new Map()));
  let quick = byMall.get(mallSlug);
  if (!quick) {
    const key = cartQueryKey(mallSlug);
    quick = new QuickCart({
      api: {
        add: async (product, quantity) => {
          const variant = product.variants.find((v) => v.available) ?? product.variants[0];
          return unwrap(
            await cartAddLine({
              path: { mall_slug: mallSlug },
              body: { product_id: product.id, variant_id: variant.id, option_ids: [], quantity, note: null },
            }),
          );
        },
        setLine: async (lineId, quantity) =>
          unwrap(await cartUpdateLine({ path: { mall_slug: mallSlug, line_id: lineId }, body: { quantity } })),
      },
      getCart: () => queryClient.getQueryData<CartOut>(key),
      setCart: (cart) => queryClient.setQueryData(key, cart),
      onError: (err) => {
        toast.error(err instanceof ApiError ? (err.detail ?? err.title) : "Could not update your cart. Please try again.");
        void queryClient.invalidateQueries({ queryKey: key });
      },
    });
    byMall.set(mallSlug, quick);
  }
  return quick;
}

const NOTHING: Record<string, number> = {};
const noSubscribe = () => () => {};

/** False on the server and while the page hydrates, true after. The menu hydrates late (it sits in
 * a Suspense boundary), often after the cart has loaded, so cart numbers must wait for this or the
 * first client render would not match the server's HTML. */
function useHydrated(): boolean {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}

/**
 * One-tap add and the card's − / + stepper. The number changes the moment it is tapped and the
 * cart is saved right behind it (see QuickCart), so quick taps are never lost. Signed-out visitors
 * are sent to sign in first and come back to the page they were on.
 */
export function useQuickAdd(mallSlug: string) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { status } = useCustomerSession();
  const cart = useCart(mallSlug);
  const quick = quickCartFor(queryClient, mallSlug);
  const pending = useSyncExternalStore(quick.subscribe, quick.pending, () => NOTHING);
  const hydrated = useHydrated();
  const quantities = useMemo(() => {
    if (!hydrated) return NOTHING;
    const out = cartQuantities(cart.data);
    for (const [id, delta] of Object.entries(pending)) out[id] = Math.max(0, (out[id] ?? 0) + delta);
    return out;
  }, [cart.data, pending, hydrated]);

  const setQuantity = useCallback(
    (product: PublicProductOut, next: number) => {
      if (status !== "authed") {
        router.push(`/account/login?next=${encodeURIComponent(pathname)}`);
        return;
      }
      if (next < quick.quantity(product.id) && hasMixedChoices(queryClient.getQueryData<CartOut>(cartQueryKey(mallSlug)), product.id)) {
        toast(`You have ${product.name} in more than one style.`, {
          description: "Remove the one you don't want from your cart.",
          action: { label: "View cart", onClick: () => router.push(`/m/${mallSlug}/cart`) },
        });
        return;
      }
      quick.change(product, next);
    },
    [status, router, pathname, quick, queryClient, mallSlug],
  );

  return { quantities, setQuantity };
}

/** The cart's item count and total as the customer should see them right now: what is saved plus
 * the taps still on their way. For the cart bar and the cart badges. */
export function useCartSummary(mallSlug: string): { count: number; totalPaise: number; stores: number } {
  const queryClient = useQueryClient();
  const cart = useCart(mallSlug);
  const quick = quickCartFor(queryClient, mallSlug);
  useSyncExternalStore(quick.subscribe, quick.pending, () => NOTHING);
  const saved = cart.data?.stores.reduce((n, s) => n + s.lines.reduce((m, l) => m + l.quantity, 0), 0) ?? 0;
  const waiting = quick.waiting();
  const hydrated = useHydrated();
  if (!hydrated) return { count: 0, totalPaise: 0, stores: 0 };
  return {
    count: Math.max(0, saved + waiting.count),
    totalPaise: Math.max(0, (cart.data?.total_paise ?? 0) + waiting.paise),
    stores: cart.data?.stores.length ?? 0,
  };
}
