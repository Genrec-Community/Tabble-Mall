"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, Building2, MapPin } from "lucide-react";
import { PageHeader, Panel, Pill } from "@/components/dash";
import { OrgSettingsForm } from "@/components/org/org-settings-form";
import { mallsListMalls, orgsGetOrg } from "@/lib/api";
import { unwrap } from "@/lib/api-error";
import { useStaffSession } from "@/lib/auth/staff-session";

export function OrgOverview() {
  const { orgId } = useParams<{ orgId: string }>();
  const { can } = useStaffSession();
  const queryClient = useQueryClient();
  const org = useQuery({ queryKey: ["org", orgId], queryFn: async () => unwrap(await orgsGetOrg({ path: { org_id: orgId } })) });
  const malls = useQuery({ queryKey: ["malls", orgId], queryFn: async () => unwrap(await mallsListMalls({ path: { org_id: orgId } })) });

  if (org.isLoading) return <p className="text-muted-foreground">Loading…</p>;
  if (!org.data) return <p className="text-destructive">Organization not found.</p>;
  const o = org.data;
  const scope = { type: "organization", organization_id: orgId, mall_id: null, store_id: null } as const;

  return (
    <section className="space-y-6">
      <PageHeader
        eyebrow="Organization"
        title={o.name}
        description={
          <span className="flex items-center gap-2">
            <Pill tone={o.status === "active" ? "good" : "bad"}>{o.status === "active" ? "Active" : "Suspended"}</Pill>
            {malls.data && `${malls.data.length} mall${malls.data.length === 1 ? "" : "s"}`}
          </span>
        }
      />
      {o.status !== "active" && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
          This organization is suspended. You can look around, but nothing can be changed until the platform reactivates it.
        </p>
      )}

      {(malls.data?.length ?? 0) > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {malls.data!.map((m) => (
            <Link
              key={m.id}
              href={`/org/${orgId}/malls/${m.id}`}
              className="group rounded-xl border bg-card p-4 shadow-sm transition-colors hover:border-primary/40"
            >
              <span className="flex items-start justify-between gap-3">
                <span className="flex size-10 items-center justify-center rounded-lg bg-brand-tint text-brand-text">
                  <Building2 className="size-5" aria-hidden />
                </span>
                <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
              </span>
              <span className="mt-3 block font-semibold">{m.name}</span>
              <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                <MapPin className="size-3" aria-hidden />
                {m.city ?? "No city"} · <span className="num">/m/{m.slug}</span>
              </span>
            </Link>
          ))}
        </div>
      )}

      <Panel title="Settings" description="Rules that apply to every mall and store in this organization." className="max-w-2xl">
        <OrgSettingsForm
          key={`${o.name}-${o.accept_timeout_s}`}
          org={o}
          canEditSettings={can("org.settings.update", scope)}
          onSaved={(updated) => queryClient.setQueryData(["org", orgId], updated)}
        />
      </Panel>
    </section>
  );
}
