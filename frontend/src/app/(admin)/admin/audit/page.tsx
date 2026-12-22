"use client";

import { AuditTable } from "@/components/audit-table";
import { PageHeader } from "@/components/dash";
import { auditListAllAudit } from "@/lib/api";
import { unwrap } from "@/lib/api-error";

export default function AdminAuditPage() {
  return (
    <section className="space-y-4">
      <PageHeader title="Audit log" description="Every change staff made, newest first." />
      <AuditTable
        queryKey={["audit", "all"]}
        fetchPage={async (cursor) => unwrap(await auditListAllAudit({ query: { cursor, limit: 50 } }))}
      />
    </section>
  );
}
