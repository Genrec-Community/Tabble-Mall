"use client";

import { Building2, ClipboardList, History, LayoutDashboard, UsersRound } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useShellSection } from "@/components/staff-shell";
import { orgsGetOrg } from "@/lib/api";
import { unwrap } from "@/lib/api-error";
import { useStaffSession } from "@/lib/auth/staff-session";

/** The organization's sections, shown in the dashboard sidebar. */
export function OrgTabs() {
  const { orgId } = useParams<{ orgId: string }>();
  const { can } = useStaffSession();
  const scope = { type: "organization", organization_id: orgId, mall_id: null, store_id: null } as const;
  const org = useQuery({
    queryKey: ["org", orgId],
    queryFn: async () => unwrap(await orgsGetOrg({ path: { org_id: orgId } })),
  });

  const items = [
    { href: `/org/${orgId}`, label: "Overview", icon: LayoutDashboard, show: true },
    { href: `/org/${orgId}/malls`, label: "Malls", icon: Building2, show: true, prefix: true },
    { href: `/org/${orgId}/orders`, label: "Orders", icon: ClipboardList, show: can("store.order.read", scope) },
    { href: `/org/${orgId}/staff`, label: "Staff", icon: UsersRound, show: can("org.staff.manage", scope) },
    { href: `/org/${orgId}/audit`, label: "Audit log", icon: History, show: can("audit.read", scope) },
  ]
    .flatMap(({ show, ...t }) => (show ? [t] : []));

  useShellSection({ title: org.data?.name ?? "Organization", subtitle: "Organization", groups: [{ items }] });
  return null;
}
