"use client";

import { useQueries } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Store } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/dash";
import { Button } from "@/components/ui/button";
import { storesGetStore } from "@/lib/api";
import { unwrap } from "@/lib/api-error";
import { useStaffSession } from "@/lib/auth/staff-session";

/** /store: the stores this person works at; jump straight in when there is only one. */
export function StorePicker() {
  const { me } = useStaffSession();
  const router = useRouter();
  const storeIds = [...new Set((me?.grants ?? []).flatMap((g) => (g.store_id ? [g.store_id] : [])))];
  const stores = useQueries({
    queries: storeIds.map((id) => ({
      queryKey: ["store", id],
      queryFn: async () => unwrap(await storesGetStore({ path: { store_id: id } })),
    })),
  });

  const onlyStoreId = storeIds.length === 1 ? storeIds[0] : null;
  useEffect(() => {
    if (onlyStoreId) router.replace(`/store/${onlyStoreId}`);
  }, [onlyStoreId, router]);

  if (onlyStoreId) return <p className="text-muted-foreground">Loading…</p>;
  if (storeIds.length === 0) {
    return (
      <section className="space-y-6">
        <PageHeader title="My stores" description="The stores you work at." />
        <EmptyState icon={Store} title="You are not on a store's team">
          <p>Stores are managed from their mall. Open a mall to see its stores.</p>
          <Button asChild className="mt-4">
            <Link href="/org">Go to your organizations</Link>
          </Button>
        </EmptyState>
      </section>
    );
  }
  return (
    <section className="space-y-6">
      <PageHeader title="Choose a store" />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {stores.map((q, i) => (
          <li key={storeIds[i]}>
            <Link className="surface lift flex items-center gap-3 rounded-2xl p-4 font-semibold" href={`/store/${storeIds[i]}`}>
              <span className="flex size-10 items-center justify-center rounded-full bg-brand-tint text-brand-text"><Store className="size-5" aria-hidden /></span>
              {q.data?.name ?? "Store"}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
