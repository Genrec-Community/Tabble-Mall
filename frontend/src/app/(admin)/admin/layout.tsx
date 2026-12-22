"use client";

import type { ReactNode } from "react";
import { Building, CreditCard, History, SlidersHorizontal } from "lucide-react";
import { StaffShell } from "@/components/staff-shell";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <StaffShell
      area="platform"
      title="Platform owner"
      nav={[
        { href: "/admin/owner", label: "Owner controls", tabLabel: "Controls", icon: SlidersHorizontal, tab: true },
        { href: "/admin", label: "Organizations", tabLabel: "Orgs", icon: Building, tab: true },
        { href: "/admin/payments", label: "Payments", icon: CreditCard, tab: true },
        { href: "/admin/audit", label: "Audit log", icon: History, tab: true },
      ]}
    >
      {children}
    </StaffShell>
  );
}
