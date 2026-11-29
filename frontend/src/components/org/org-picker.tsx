"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Building2 } from "lucide-react";
import { PageHeader } from "@/components/dash";
import { orgsListOrgs } from "@/lib/api";
import { unwrap } from "@/lib/api-error";

/** /org: jump straight in when there is one organization, otherwise let the user choose. */
export function OrgPicker() {
  const router = useRouter();
  const orgs = useQuery({ queryKey: ["orgs", "mine"], queryFn: async () => unwrap(await orgsListOrgs({ query: { limit: 100 } })) });
  const items = orgs.data?.items;
  const onlyOrgId = items?.length === 1 ? items[0].id : null;

  useEffect(() => {
    if (onlyOrgId) router.replace(`/org/${onlyOrgId}`);
  }, [onlyOrgId, router]);

  if (orgs.isLoading || onlyOrgId || !items) return <p className="text-muted-foreground">Loading…</p>;

  if (items.length === 0) return <p className="text-muted-foreground">You are not part of an organization yet.</p>;
  return (
    <section className="space-y-6">
      <PageHeader title="Choose an organization" />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((o) => (
          <li key={o.id}>
            <Link className="flex items-center gap-3 rounded-xl border bg-card p-4 font-semibold shadow-sm hover:border-primary/40" href={`/org/${o.id}`}>
              <span className="flex size-10 items-center justify-center rounded-lg bg-brand-tint text-brand-text"><Building2 className="size-5" aria-hidden /></span>
              {o.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
