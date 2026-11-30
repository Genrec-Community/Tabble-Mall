"use client";

import type { ReactNode } from "react";
import { Building2 } from "lucide-react";
import { StaffShell } from "@/components/staff-shell";

export default function OrgLayout({ children }: { children: ReactNode }) {
  return (
    <StaffShell area="org" title="Organization dashboard" nav={[{ href: "/org", label: "My organizations", icon: Building2 }]}>
      {children}
    </StaffShell>
  );
}
