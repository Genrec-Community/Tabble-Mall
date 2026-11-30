"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ProductForm } from "@/components/store/product-form";
import { useStoreScope } from "@/components/store/use-store-scope";
import { Pencil, Plus, Trash2, UtensilsCrossed } from "lucide-react";
import { FoodMark } from "@/components/customer/lux";
import { PageHeader, Pill } from "@/components/dash";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  catalogArchiveProduct,
  catalogCreateCategory,
  catalogDeleteCategory,
  catalogListCategories,
  catalogListProducts,
  catalogSetAvailability,
  type ProductOut,
} from "@/lib/api";
import { ApiError, ensureOk, unwrap } from "@/lib/api-error";
import { useStaffSession } from "@/lib/auth/staff-session";
import { useFeatures } from "@/lib/features";
import { formatPaise } from "@/lib/money";
import { cn } from "@/lib/utils";

/** When a "sold out for today" is still running, the moment it ends; otherwise null. */
function soldOutTill(p: ProductOut): Date | null {
  if (!p.sold_out_until) return null;
  const until = new Date(p.sold_out_until);
  return until.getTime() > Date.now() ? until : null;
}

const message = (err: unknown, fallback: string) => (err instanceof ApiError ? (err.detail ?? err.title) : fallback);

export function MenuManager() {
  const { storeId, scope, store, purgePublicMenu } = useStoreScope();
  const { can } = useStaffSession();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<ProductOut | "new" | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const features = useFeatures();

  const products = useQuery({ queryKey: ["products", storeId], queryFn: async () => unwrap(await catalogListProducts({ path: { store_id: storeId } })) });
  const categories = useQuery({ queryKey: ["categories", storeId], queryFn: async () => unwrap(await catalogListCategories({ path: { store_id: storeId } })) });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["products", storeId] });
    void queryClient.invalidateQueries({ queryKey: ["categories", storeId] });
    void purgePublicMenu();
  };

  const toggle = useMutation({
    mutationFn: async (p: ProductOut) => unwrap(await catalogSetAvailability({ path: { store_id: storeId, product_id: p.id }, body: { is_available: !p.is_available } })),
    onSuccess: refresh,
    onError: (err) => toast.error(message(err, "Could not update.")),
  });
  const soldOutToday = useMutation({
    mutationFn: async ({ p, on }: { p: ProductOut; on: boolean }) => unwrap(await catalogSetAvailability({ path: { store_id: storeId, product_id: p.id }, body: { sold_out_today: on } })),
    onSuccess: (_data, { on }) => { if (on) toast.success("Sold out for today. It comes back at midnight."); refresh(); },
    onError: (err) => toast.error(message(err, "Could not update.")),
  });
  const archive = useMutation({
    mutationFn: async (p: ProductOut) => ensureOk(await catalogArchiveProduct({ path: { store_id: storeId, product_id: p.id } })),
    onSuccess: () => { toast.success("Removed from the menu."); refresh(); },
    onError: (err) => toast.error(message(err, "Could not remove.")),
  });
  const addCategory = useMutation({
    mutationFn: async () => unwrap(await catalogCreateCategory({ path: { store_id: storeId }, body: { name: newCategory.trim(), position: categories.data?.length ?? 0 } })),
    onSuccess: () => { setNewCategory(""); refresh(); },
    onError: (err) => toast.error(message(err, "Could not add the category.")),
  });
  const removeCategory = useMutation({
    mutationFn: async (id: string) => ensureOk(await catalogDeleteCategory({ path: { store_id: storeId, category_id: id } })),
    onSuccess: refresh,
  });

  if (!scope) return <p className="text-muted-foreground">Loading…</p>;
  const canWrite = can("store.product.write", scope);
  const canStock = can("store.stock.update", scope);
  const byCategory = (id: string | null) => (products.data ?? []).filter((p) => (p.category_id ?? null) === id);
  const groups = [...(categories.data ?? []).map((c) => ({ id: c.id as string | null, name: c.name })), { id: null, name: "No category" }];

  function submitCategory(e: FormEvent) { e.preventDefault(); if (newCategory.trim()) addCategory.mutate(); }

  const all = products.data ?? [];
  const soldOut = all.filter((p) => !p.is_available || soldOutTill(p)).length;

  return (
    <section className="space-y-6">
      <PageHeader
        title={<>Menu{store ? <span className="text-muted-foreground"> · {store.name}</span> : null}</>}
        description={
          products.data
            ? `${all.length} item${all.length === 1 ? "" : "s"} in ${categories.data?.length ?? 0} categor${categories.data?.length === 1 ? "y" : "ies"}${soldOut ? ` · ${soldOut} sold out` : ""}. Changes show on the customer page at once.`
            : undefined
        }
        actions={canWrite && <Button onClick={() => setEditing("new")}><Plus aria-hidden />Add an item</Button>}
      />
      {canWrite && (
        <form onSubmit={submitCategory} className="flex max-w-md gap-2">
          <Input aria-label="New category" className="bg-card" placeholder="New category, e.g. Burgers" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} maxLength={120} />
          <Button type="submit" variant="outline" disabled={addCategory.isPending}>Add category</Button>
        </form>
      )}
      {products.isLoading && <p className="text-muted-foreground">Loading…</p>}
      {groups.map((g) => {
        const rows = byCategory(g.id);
        if (rows.length === 0 && g.id === null) return null;
        return (
          <div key={g.id ?? "none"} className="overflow-hidden rounded-xl border bg-card shadow-sm">
            <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-3">
              <h2 className="font-semibold">{g.name}</h2>
              <span className="num text-xs text-muted-foreground">{rows.length}</span>
              {g.id && canWrite && rows.length === 0 && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => removeCategory.mutate(g.id!)}>Delete category</Button>}
            </div>
            {rows.length === 0 && <p className="px-4 py-6 text-sm text-muted-foreground">No items yet.</p>}
            <ul className="divide-y">
              {rows.map((p) => {
                const today = p.is_available && soldOutTill(p);
                return (
                <li key={p.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3", (!p.is_available || today) && "bg-muted/30")}>
                  <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-secondary">
                    {p.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- bucket/CDN URL; the dashboard does not need next/image resizing
                      <img src={p.image_url} alt="" className={cn("size-full object-cover", (!p.is_available || today) && "opacity-50 grayscale")} />
                    ) : (
                      <UtensilsCrossed className="size-5 text-muted-foreground" aria-hidden />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      <FoodMark diet={p.diet} />
                      <span className={cn((!p.is_available || today) && "text-muted-foreground")}>{p.name}</span>
                      {!p.is_available && <Pill tone="bad">Sold out</Pill>}
                      {today && <Pill tone="preparing">Sold out today · back tomorrow</Pill>}
                    </p>
                    <p className="num mt-0.5 text-sm text-muted-foreground">
                      {p.variants.map((v) => `${v.name} ${formatPaise(v.price_paise)}${p.stock_mode === "counted" ? ` (${v.stock_count} left)` : ""}`).join(" · ")}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {canStock && today && <Button size="sm" variant="outline" onClick={() => soldOutToday.mutate({ p, on: false })} aria-label={`Back on sale: ${p.name}`}>Back on sale</Button>}
                    {canStock && features.on("auto_sold_out") && p.is_available && !today && <Button size="sm" variant="outline" onClick={() => soldOutToday.mutate({ p, on: true })} aria-label={`Sold out today: ${p.name}`}>Sold out today</Button>}
                    {canStock && <Button size="sm" variant="outline" onClick={() => toggle.mutate(p)} aria-label={`${p.is_available ? "Mark sold out" : "Mark available"}: ${p.name}`}>{p.is_available ? "Mark sold out" : "Mark available"}</Button>}
                    {canWrite && <Button size="sm" variant="secondary" onClick={() => setEditing(p)}><Pencil aria-hidden />Edit</Button>}
                    {canWrite && <Button size="icon-sm" variant="ghost" className="text-muted-foreground hover:text-destructive" aria-label={`Remove ${p.name}`} title="Remove" onClick={() => window.confirm(`Remove ${p.name} from the menu?`) && archive.mutate(p)}><Trash2 aria-hidden /></Button>}
                  </div>
                </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {editing && (
        <Dialog open onOpenChange={(open) => !open && setEditing(null)}>
          <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
            <DialogHeader><DialogTitle>{editing === "new" ? "Add an item" : `Edit ${editing.name}`}</DialogTitle></DialogHeader>
            <ProductForm storeId={storeId} product={editing === "new" ? null : editing} onSaved={() => { setEditing(null); refresh(); }} />
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
