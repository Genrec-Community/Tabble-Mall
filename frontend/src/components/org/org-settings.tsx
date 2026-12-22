"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { PageHeader, Panel } from "@/components/dash";
import { OrgSettingsForm } from "@/components/org/org-settings-form";
import { orgsGetOrg } from "@/lib/api";
import { unwrap } from "@/lib/api-error";
import { useStaffSession } from "@/lib/auth/staff-session";

export function OrgSettings() {
  const { orgId } = useParams<{ orgId: string }>();
  const { can } = useStaffSession();
  const queryClient = useQueryClient();
  const org = useQuery({ queryKey: ["org", orgId], queryFn: async () => unwrap(await orgsGetOrg({ path: { org_id: orgId } })) });
  const o = org.data;
  if (org.isLoading) return <p className="text-muted-foreground">Loading…</p>;
  if (!o) return <p className="text-destructive">Organization not found.</p>;
  return (
    <section className="space-y-6">
      <PageHeader title="Settings" description="Rules that apply to every mall and store in this organization." />
      <Panel className="max-w-2xl">
        <OrgSettingsForm
          key={`${o.name}-${o.accept_timeout_s}`}
          org={o}
          canEditSettings={can("org.settings.update", { type: "organization", organization_id: orgId, mall_id: null, store_id: null })}
          onSaved={(updated) => queryClient.setQueryData(["org", orgId], updated)}
        />
      </Panel>
    </section>
  );
}
