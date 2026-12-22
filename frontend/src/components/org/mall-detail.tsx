"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CombosManager } from "@/components/org/combos-manager";
import { MallQrCard } from "@/components/org/mall-qr";
import { BarChart3, ExternalLink, Store } from "lucide-react";
import { DangerZone, DeleteTenantButton } from "@/components/admin/delete-tenant";
import { StoreLogo } from "@/components/customer/store-logo";
import { EmptyState, PageHeader, Panel, Pill } from "@/components/dash";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  mallsActivateMall,
  mallsGetMall,
  mallsSuspendMall,
  mallsUpdateMall,
  storesActivateStore,
  storesCreateStore,
  storesListStores,
  storesSuspendStore,
  storesUpdateStore,
  type MallOut,
  type StoreOut,
} from "@/lib/api";
import { refreshMallPage } from "@/app/actions/revalidate";
import { ApiError, unwrap } from "@/lib/api-error";
import { useStaffSession } from "@/lib/auth/staff-session";
import { useFeatures } from "@/lib/features";
import { slugify } from "@/lib/slug";

/** Customers see the mall page from a cache; tell it something changed. Never blocks the UI. */
const refreshPublic = (slug: string) => {
  void refreshMallPage(slug).catch(() => undefined);
};

const oops = (fallback: string) => (err: unknown) =>
  toast.error(err instanceof ApiError ? (err.detail ?? err.title) : fallback);

export function MallDetail() {
  const { orgId, mallId } = useParams<{ orgId: string; mallId: string }>();
  const router = useRouter();
  const { can } = useStaffSession();
  const queryClient = useQueryClient();
  const mall = useQuery({ queryKey: ["mall", mallId], queryFn: async () => unwrap(await mallsGetMall({ path: { mall_id: mallId } })) });
  const stores = useQuery({ queryKey: ["stores", mallId], queryFn: async () => unwrap(await storesListStores({ path: { mall_id: mallId } })) });
  const scope = { type: "mall", organization_id: orgId, mall_id: mallId, store_id: null } as const;
  const canMall = can("org.mall.manage", scope);
  const features = useFeatures();
  const canStores = can("org.store.manage", scope);

  const refreshStores = () => {
    if (mall.data) refreshPublic(mall.data.slug);
    return queryClient.invalidateQueries({ queryKey: ["stores", mallId] });
  };
  const mallStatus = useMutation({
    mutationFn: async (suspend: boolean) =>
      unwrap(suspend ? await mallsSuspendMall({ path: { mall_id: mallId } }) : await mallsActivateMall({ path: { mall_id: mallId } })),
    onSuccess: (m) => {
      queryClient.setQueryData(["mall", mallId], m);
      refreshPublic(m.slug);
    },
    onError: oops("Could not change the mall's status."),
  });
  const storeStatus = useMutation({
    mutationFn: async ({ store, suspend }: { store: StoreOut; suspend: boolean }) =>
      unwrap(suspend ? await storesSuspendStore({ path: { store_id: store.id } }) : await storesActivateStore({ path: { store_id: store.id } })),
    onSuccess: refreshStores,
    onError: oops("Could not change the store's status."),
  });

  if (mall.isLoading) return <p className="text-muted-foreground">Loading…</p>;
  if (!mall.data) return <p className="text-destructive">Mall not found.</p>;
  const m = mall.data;
  const publicPath = `/m/${m.slug}`;

  return (
    <div className="space-y-6">
      <Link href={`/org/${orgId}/malls`} className="inline-block text-sm text-muted-foreground underline-offset-4 hover:underline">← All malls</Link>
      <PageHeader
        hero
        eyebrow={m.city ?? "Mall"}
        title={m.name}
        description={
          <span className="mt-1 flex flex-wrap items-center gap-2">
            <Pill tone={m.status === "active" ? "good" : "bad"}>{m.status === "active" ? "Open to customers" : "Suspended"}</Pill>
            <span className="num">{publicPath}</span>
          </span>
        }
        actions={
          <>
            <Button asChild>
              <Link href={publicPath} prefetch={false} target="_blank"><ExternalLink aria-hidden />Customer page</Link>
            </Button>
            {can("store.report.read", scope) && features.on("sales_reports") && (
              <Button asChild variant="outline"><Link href={`/org/${orgId}/malls/${mallId}/reports`}><BarChart3 aria-hidden />Sales report</Link></Button>
            )}
            {canMall && (m.status === "active" ? (
              <ConfirmDialog
                trigger={<Button variant="outline">Suspend</Button>}
                title="Suspend this mall?"
                description="Customers can no longer open it and nothing in it can be changed."
                confirmLabel="Yes, suspend"
                destructive
                onConfirm={() => mallStatus.mutateAsync(true)}
              />
            ) : (
              <Button variant="outline" onClick={() => mallStatus.mutate(false)}>Activate</Button>
            ))}
          </>
        }
      />

      <section aria-label="Stores" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold">Stores</h2>
            <p className="text-sm text-muted-foreground">Each store runs its own kitchen, menu and payouts.</p>
          </div>
          {canStores && <NewStoreButton mallId={mallId} onCreated={refreshStores} />}
        </div>
        {stores.isLoading && <p className="text-muted-foreground">Loading…</p>}
        {stores.data?.length === 0 && <EmptyState icon={Store} title="No stores yet">Add one for each restaurant in the mall.</EmptyState>}
        <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {stores.data?.map((s) => (
            <li key={s.id} className="surface flex flex-col gap-4 rounded-3xl p-5">
              <div className="flex items-center gap-3.5">
                <StoreLogo name={s.name} logoUrl={null} size="size-12" />
                <div className="min-w-0 flex-1">
                  <h3 className="font-display truncate text-lg font-semibold">
                    <Link className="underline-offset-4 hover:underline" href={`/store/${s.id}`}>{s.name}</Link>
                  </h3>
                  <p className="num truncate text-xs text-muted-foreground">{s.slug}</p>
                </div>
                <Pill tone={s.status === "active" ? "good" : "bad"}>{s.status === "active" ? "Active" : "Suspended"}</Pill>
              </div>
              {canStores && (
                <div className="mt-auto flex items-center gap-2">
                  <RenameStoreButton store={s} onDone={refreshStores} />
                  {s.status === "active" ? (
                    <ConfirmDialog
                      trigger={<Button variant="outline" size="sm">Suspend</Button>}
                      title={`Suspend ${s.name}?`}
                      description="The store disappears from the mall page and its team cannot change anything."
                      confirmLabel="Yes, suspend"
                      destructive
                      onConfirm={() => storeStatus.mutateAsync({ store: s, suspend: true })}
                    />
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => storeStatus.mutate({ store: s, suspend: false })}>Activate</Button>
                  )}
                  <span className="ml-auto"><DeleteTenantButton kind="store" id={s.id} name={s.name} mallSlugs={[m.slug]} /></span>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        {features.on("mall_qr") && <MallQrCard slug={m.slug} orgId={orgId} mallId={mallId} />}
        {canMall && (
          <Panel title="Details">
            <EditMallForm key={`${m.name}-${m.city}-${m.address}`} mall={m} onSaved={(updated) => { queryClient.setQueryData(["mall", mallId], updated); refreshPublic(updated.slug); }} />
          </Panel>
        )}
      </div>

      {features.on("offers") && canMall && (
        <CombosManager mallId={mallId} stores={stores.data ?? []} canWrite={canMall && m.status === "active"} onChanged={() => refreshPublic(m.slug)} />
      )}

      <DangerZone kind="mall" id={m.id} name={m.name} mallSlugs={[m.slug]} onDeleted={() => router.push(`/org/${orgId}/malls`)} />
    </div>
  );
}

function EditMallForm({ mall, onSaved }: { mall: MallOut; onSaved: (m: MallOut) => void }) {
  const [name, setName] = useState(mall.name);
  const [city, setCity] = useState(mall.city ?? "");
  const [address, setAddress] = useState(mall.address ?? "");
  const save = useMutation({
    mutationFn: async () => unwrap(await mallsUpdateMall({ path: { mall_id: mall.id }, body: { name, city: city.trim() || null, address: address.trim() || null } })),
    onSuccess: (m) => { toast.success("Saved."); onSaved(m); },
    onError: oops("Could not save."),
  });
  function submit(e: FormEvent) { e.preventDefault(); save.mutate(); }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2"><Label htmlFor="edit-mall-name">Name</Label><Input id="edit-mall-name" value={name} required onChange={(e) => setName(e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="edit-mall-city">City</Label><Input id="edit-mall-city" value={city} onChange={(e) => setCity(e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="edit-mall-address">Address</Label><Input id="edit-mall-address" value={address} onChange={(e) => setAddress(e.target.value)} /></div>
      <Button type="submit" disabled={save.isPending}>Save</Button>
    </form>
  );
}

function NewStoreButton({ mallId, onCreated }: { mallId: string; onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [touched, setTouched] = useState(false);
  const create = useMutation({
    mutationFn: async () => unwrap(await storesCreateStore({ path: { mall_id: mallId }, body: { name, slug } })),
    onSuccess: () => { toast.success("Store created."); setOpen(false); setName(""); setSlug(""); setTouched(false); onCreated(); },
    onError: oops("Could not create the store."),
  });
  function submit(e: FormEvent) { e.preventDefault(); create.mutate(); }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button>New store</Button></DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader><DialogTitle>New store</DialogTitle></DialogHeader>
          <div className="space-y-2"><Label htmlFor="store-name">Name</Label><Input id="store-name" value={name} required onChange={(e) => { setName(e.target.value); if (!touched) setSlug(slugify(e.target.value)); }} /></div>
          <div className="space-y-2"><Label htmlFor="store-slug">Slug</Label><Input id="store-slug" value={slug} required pattern="[a-z0-9\-]{3,60}" onChange={(e) => { setSlug(e.target.value); setTouched(true); }} /></div>
          <DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={create.isPending}>Create</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RenameStoreButton({ store, onDone }: { store: StoreOut; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(store.name);
  const rename = useMutation({
    mutationFn: async () => unwrap(await storesUpdateStore({ path: { store_id: store.id }, body: { name } })),
    onSuccess: () => { setOpen(false); onDone(); },
    onError: oops("Could not rename the store."),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="outline" size="sm">Rename</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Rename {store.name}</DialogTitle></DialogHeader>
        <div className="space-y-2"><Label htmlFor={`rename-${store.id}`}>Name</Label><Input id={`rename-${store.id}`} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={() => rename.mutate()} disabled={rename.isPending || !name.trim()}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
