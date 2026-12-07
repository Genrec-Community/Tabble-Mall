"use client";

import { useQuery } from "@tanstack/react-query";
import { cartGetCart } from "@/lib/api";
import { unwrap } from "@/lib/api-error";
import { useCustomerSession } from "@/lib/auth/customer-session";

export function cartQueryKey(mallSlug: string) {
  return ["cart", mallSlug] as const;
}

/** Cart for the signed-in customer; nothing is fetched for visitors who are not signed in. */
export function useCart(mallSlug: string) {
  const { status } = useCustomerSession();
  return useQuery({
    queryKey: cartQueryKey(mallSlug),
    queryFn: async () => unwrap(await cartGetCart({ path: { mall_slug: mallSlug } })),
    enabled: status === "authed" && mallSlug !== "",
  });
}
