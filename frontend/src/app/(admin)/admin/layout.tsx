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
        { href: "/admin/owner", label: "Owner controls", icon: SlidersHorizontal },
        { href: "/admin", label: "Organizations", icon: Building },
        { href: "/admin/payments", label: "Payments", icon: CreditCard },
        { href: "/admin/audit", label: "Audit log", icon: History },
      ]}
    >
      {children}
    </StaffShell>
  );
}
