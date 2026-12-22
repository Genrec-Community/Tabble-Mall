"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ProductForm } from "@/components/store/product-form";
import { useStoreScope } from "@/components/store/use-store-scope";
import { Pencil, Plus, Search, Trash2, UtensilsCrossed } from "lucide-react";
import { DeleteDialog, type ConfirmHeaders } from "@/components/delete-dialog";
import { FoodMark } from "@/components/customer/lux";
import { EmptyState, PageHeader, Pill } from "@/components/dash";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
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
  const { storeId, scope, purgePublicMenu } = useStoreScope();
  const { can } = useStaffSession();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<ProductOut | "new" | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [query, setQuery] = useState("");
  const [section, setSection] = useState<string | null>("all");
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
  async function archive(p: ProductOut, headers: ConfirmHeaders) {
    ensureOk(await catalogArchiveProduct({ path: { store_id: storeId, product_id: p.id }, headers }));
    refresh();
  }
  async function removeCategory(id: string, headers: ConfirmHeaders) {
    ensureOk(await catalogDeleteCategory({ path: { store_id: storeId, category_id: id }, headers }));
    setSection("all");
    refresh();
  }
  const addCategory = useMutation({
    mutationFn: async () => unwrap(await catalogCreateCategory({ path: { store_id: storeId }, body: { name: newCategory.trim(), position: categories.data?.length ?? 0 } })),
    onSuccess: () => { setNewCategory(""); refresh(); },
    onError: (err) => toast.error(message(err, "Could not add the category.")),
  });

  if (!scope) return <p className="text-muted-foreground">Loading…</p>;
  const canWrite = can("store.product.write", scope);
  const canStock = can("store.stock.update", scope);
  const all = products.data ?? [];
  const offSale = (p: ProductOut) => !p.is_available || !!soldOutTill(p);
  const soldOut = all.filter(offSale).length;
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (p: ProductOut) =>
    words.every((w) => `${p.name} ${p.description ?? ""}`.toLowerCase().includes(w)) && (section !== "sold-out" || offSale(p));
  const groups = [...(categories.data ?? []).map((c) => ({ id: c.id as string | null, name: c.name })), { id: null, name: "No category" }]
    .map((g) => ({ ...g, all: all.filter((p) => (p.category_id ?? null) === g.id) }))
    .map((g) => ({ ...g, rows: g.all.filter(matches) }));
  const filtering = words.length > 0 || section === "sold-out";
  const shown = groups.filter(
    (g) => (section === "all" || section === "sold-out" || section === g.id) && (filtering ? g.rows.length > 0 : g.id !== null || g.all.length > 0),
  );
  const chips = [
    { key: "all", label: "Everything", count: all.length },
    ...groups.filter((g) => g.id).map((g) => ({ key: g.id!, label: g.name, count: g.all.length })),
    ...(soldOut ? [{ key: "sold-out", label: "Sold out", count: soldOut }] : []),
  ];

  function submitCategory(e: FormEvent) { e.preventDefault(); if (newCategory.trim()) addCategory.mutate(); }

  return (
    <section className="space-y-6">
      <PageHeader
        title="Menu"
        description={
          products.data
            ? `${all.length} item${all.length === 1 ? "" : "s"} in ${categories.data?.length ?? 0} categor${categories.data?.length === 1 ? "y" : "ies"}${soldOut ? ` · ${soldOut} sold out` : ""}. Changes show on the customer page at once.`
            : undefined
        }
        actions={canWrite && <Button size="lg" className="rounded-full" onClick={() => setEditing("new")}><Plus aria-hidden />Add an item</Button>}
      />
      <div className="surface space-y-4 rounded-3xl p-4 sm:p-5">
        <div className="flex flex-wrap gap-3">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-brand-text" aria-hidden />
            <Input type="search" aria-label="Find a dish" placeholder="Find a dish" className="h-11 rounded-full pl-11" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {canWrite && (
            <form onSubmit={submitCategory} className="flex min-w-0 flex-1 basis-72 gap-2">
              <Input aria-label="New category" className="h-11 rounded-full" placeholder="New category, e.g. Burgers" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} maxLength={120} />
              <Button type="submit" variant="outline" className="h-11 rounded-full" disabled={addCategory.isPending}>Add category</Button>
            </form>
          )}
        </div>
        <div role="group" aria-label="Show" className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              aria-pressed={section === c.key}
              onClick={() => setSection(c.key)}
              className={cn(
                "flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors",
                section === c.key ? "bg-nav-pill" : "btn-quiet text-foreground",
              )}
            >
              {c.label}
              <span className="num text-xs opacity-80">{c.count}</span>
            </button>
          ))}
        </div>
      </div>
      {products.isLoading && <p className="text-muted-foreground">Loading…</p>}
      {products.isSuccess && all.length === 0 && groups.length === 1 && (
        <EmptyState icon={UtensilsCrossed} title="Your menu is empty">Add a category such as Burgers, then your first dish.</EmptyState>
      )}
      {filtering && shown.length === 0 && all.length > 0 && <EmptyState icon={Search} title="No dish matches">Try another word, or pick Everything.</EmptyState>}
      {shown.map((g) => (
        <div key={g.id ?? "none"} className="space-y-3">
          <div className="flex min-h-9 items-center gap-2.5">
            <h2 className="font-display text-xl font-semibold">{g.name}</h2>
            <span className="num rounded-full bg-secondary px-2.5 text-xs font-semibold text-muted-foreground">{g.rows.length}</span>
            {g.id && canWrite && (
              <DeleteDialog
                trigger={<Button size="sm" variant="ghost" className="ml-auto text-muted-foreground hover:text-destructive" aria-label={`Delete category ${g.name}`}><Trash2 aria-hidden />Delete category</Button>}
                title={`Delete the ${g.name} category?`}
                description={g.all.length ? "Its dishes stay on sale, under no category." : "It has no dishes."}
                success="Category deleted."
                onDelete={(headers) => removeCategory(g.id!, headers)}
              />
            )}
          </div>
          {g.rows.length === 0 ? (
            <EmptyState title="No items yet" />
          ) : (
            <ul className="grid gap-3 xl:grid-cols-2">
              {g.rows.map((p) => {
                const today = p.is_available && soldOutTill(p);
                const off = offSale(p);
                return (
                  <li key={p.id} className="surface flex gap-4 rounded-3xl p-3.5">
                    <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-secondary">
                      {p.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element -- bucket/CDN URL; the dashboard does not need next/image resizing
                        <img src={p.image_url} alt="" loading="lazy" className={cn("size-full object-cover", off && "opacity-50 grayscale")} />
                      ) : (
                        <UtensilsCrossed className="size-6 text-muted-foreground" aria-hidden />
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start gap-2">
                        <p className={cn("min-w-0 flex-1 leading-snug font-semibold", off && "text-muted-foreground")}>
                          <span className="mr-2 inline-flex align-[-0.1em]"><FoodMark diet={p.diet} /></span>
                          {p.name}
                        </p>
                        {canStock && (
                          <Switch
                            checked={p.is_available}
                            disabled={toggle.isPending}
                            onCheckedChange={() => toggle.mutate(p)}
                            aria-label={`${p.name} is on sale`}
                            title={p.is_available ? "On sale" : "Sold out"}
                          />
                        )}
                      </div>
                      <p className="num mt-1 text-sm text-muted-foreground">
                        {p.variants.map((v) => `${p.variants.length > 1 ? `${v.name} ` : ""}${formatPaise(v.price_paise)}${p.stock_mode === "counted" ? ` (${v.stock_count} left)` : ""}`).join(" · ")}
                      </p>
                      {off && <p className="mt-1.5">{today ? <Pill tone="preparing">Sold out today · back tomorrow</Pill> : <Pill tone="bad">Sold out</Pill>}</p>}
                      <div className="mt-auto -me-2 flex items-center gap-1.5 pt-3 max-sm:[&_[data-size=sm]]:px-2.5">
                        {canStock && today && <Button size="sm" variant="outline" onClick={() => soldOutToday.mutate({ p, on: false })} aria-label={`Back on sale: ${p.name}`}>Back on sale</Button>}
                        {canStock && features.on("auto_sold_out") && p.is_available && !today && <Button size="sm" variant="outline" onClick={() => soldOutToday.mutate({ p, on: true })} aria-label={`Sold out today: ${p.name}`}>Sold out today</Button>}
                        {canWrite && <Button size="sm" variant="outline" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}><Pencil aria-hidden />Edit</Button>}
                        {canWrite && (
                          <DeleteDialog
                            trigger={<Button size="icon" variant="ghost" className="ml-auto text-muted-foreground hover:text-destructive" aria-label={`Delete ${p.name}`} title="Delete"><Trash2 aria-hidden /></Button>}
                            title={`Delete ${p.name}?`}
                            description="It leaves the menu for good. Past orders still show it. If it is only out of stock, switch it off instead."
                            success={`${p.name} deleted.`}
                            onDelete={(headers) => archive(p, headers)}
                          />
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ))}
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
