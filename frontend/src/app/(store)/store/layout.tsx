"use client";

import type { ReactNode } from "react";
import { Store } from "lucide-react";
import { StaffShell } from "@/components/staff-shell";

export default function StoreLayout({ children }: { children: ReactNode }) {
  return (
    <StaffShell area="store" title="Store dashboard" nav={[{ href: "/store", label: "My stores", icon: Store }]}>
      {children}
    </StaffShell>
  );
}
