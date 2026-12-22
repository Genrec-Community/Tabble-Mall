"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DangerZone } from "@/components/admin/delete-tenant";
import { PageHeader, Panel, Pill } from "@/components/dash";
import { DataTable, type Column } from "@/components/data-table";
import { OrgSettingsForm } from "@/components/org/org-settings-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { mallsListMalls, orgsActivateOrg, orgsGetOrg, orgsSuspendOrg, type MallOut } from "@/lib/api";
import { ApiError, unwrap } from "@/lib/api-error";

const mallColumns: Column<MallOut>[] = [
  { header: "Mall", cell: (m) => <Link className="font-medium underline-offset-4 hover:underline" href={`/org/${m.organization_id}/malls/${m.id}`}>{m.name}</Link> },
  { header: "Slug", cell: (m) => <span className="font-mono text-xs">{m.slug}</span> },
  { header: "City", cell: (m) => m.city ?? "—" },
  { header: "Status", cell: (m) => <Badge variant={m.status === "active" ? "default" : "destructive"}>{m.status}</Badge> },
];

export function AdminOrgDetail() {
  const { orgId } = useParams<{ orgId: string }>();
  const queryClient = useQueryClient();
  const router = useRouter();
  const org = useQuery({ queryKey: ["org", orgId], queryFn: async () => unwrap(await orgsGetOrg({ path: { org_id: orgId } })) });
  const malls = useQuery({ queryKey: ["malls", orgId], queryFn: async () => unwrap(await mallsListMalls({ path: { org_id: orgId } })) });

  const setStatus = useMutation({
    mutationFn: async (suspend: boolean) =>
      unwrap(suspend ? await orgsSuspendOrg({ path: { org_id: orgId } }) : await orgsActivateOrg({ path: { org_id: orgId } })),
    onSuccess: (updated) => queryClient.setQueryData(["org", orgId], updated),
    onError: (err) => toast.error(err instanceof ApiError ? (err.detail ?? err.title) : "Could not change the status."),
  });

  if (org.isLoading) return <p className="text-muted-foreground">Loading…</p>;
  if (!org.data) return <p className="text-destructive">Organization not found.</p>;
  const o = org.data;

  return (
    <div className="space-y-6">
      <Link href="/admin" className="inline-block text-sm text-muted-foreground underline-offset-4 hover:underline">← Organizations</Link>
      <PageHeader
        hero
        eyebrow="Organization"
        title={o.name}
        description={
          <span className="mt-1 flex flex-wrap items-center gap-2">
            <Pill tone={o.status === "active" ? "good" : "bad"}>{o.status === "active" ? "Active" : "Suspended"}</Pill>
            <span className="num">{o.slug}</span>
          </span>
        }
        actions={
          <>
            <Button asChild><Link href={`/org/${o.id}`}>Open its dashboard</Link></Button>
            {o.status === "active" ? (
              <ConfirmDialog
                trigger={<Button variant="outline">Suspend</Button>}
                title="Suspend this organization?"
                description="Its staff can still sign in and look around, but nobody can change anything and its malls disappear from the public pages."
                confirmLabel="Yes, suspend"
                destructive
                onConfirm={() => setStatus.mutateAsync(true)}
              />
            ) : (
              <Button variant="outline" onClick={() => setStatus.mutate(false)}>Activate</Button>
            )}
          </>
        }
      />

      <Panel title="Settings" description="Rules that apply to every mall and store in this organization.">
        <OrgSettingsForm
          key={`${o.name}-${o.accept_timeout_s}`}
          org={o}
          canEditSettings
          onSaved={(updated) => queryClient.setQueryData(["org", orgId], updated)}
        />
      </Panel>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold">Malls</h2>
        {malls.isLoading ? <p className="text-muted-foreground">Loading…</p> : <DataTable columns={mallColumns} rows={malls.data ?? []} rowKey={(m) => m.id} empty="No malls yet." />}
      </section>

      <DangerZone kind="org" id={o.id} name={o.name} mallSlugs={(malls.data ?? []).map((m) => m.slug)} onDeleted={() => router.push("/admin")} />
    </div>
  );
}
