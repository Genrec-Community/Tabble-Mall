"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { refreshMallPage } from "@/app/actions/revalidate";
import { DeleteDialog, type ConfirmHeaders } from "@/components/delete-dialog";
import { Button } from "@/components/ui/button";
import { ownerDeleteMall, ownerDeleteOrg, ownerDeleteStore } from "@/lib/api";
import { ensureOk } from "@/lib/api-error";
import { useStaffSession } from "@/lib/auth/staff-session";

type Kind = "org" | "mall" | "store";
const WORD: Record<Kind, string> = { org: "organization", mall: "mall", store: "store" };
const TAKES: Record<Kind, string[]> = {
  org: ["Every mall and store in it, with their menus, offers and printers", "The access of everyone who works there"],
  mall: ["Every store in it, with their menus, offers and printers", "Its QR code stops working", "The access of everyone who works only there"],
  store: ["Its menu, offers and printers", "The access of everyone who works only there"],
};

const remove = (kind: Kind, id: string, headers: ConfirmHeaders) =>
  kind === "org"
    ? ownerDeleteOrg({ path: { org_id: id }, headers })
    : kind === "mall"
      ? ownerDeleteMall({ path: { mall_id: id }, headers })
      : ownerDeleteStore({ path: { store_id: id }, headers });

/** Only a platform admin deletes an organization, a mall or a store (the API checks it too). */
export function useCanDeleteTenants() {
  return useStaffSession().can("platform.org.manage");
}

/**
 * Deletes an organization, a mall or a store for good, after the admin's password. Refused by the
 * server while an order is open or money is still moving, with the reason shown in the dialog.
 */
export function DeleteTenantButton({
  kind,
  id,
  name,
  mallSlugs,
  trigger,
  onDeleted,
}: {
  kind: Kind;
  id: string;
  name: string;
  /** Public pages that change, so customers see it at once. */
  mallSlugs: string[];
  trigger?: ReactNode;
  onDeleted?: () => void;
}) {
  const queryClient = useQueryClient();
  if (!useCanDeleteTenants()) return null;
  return (
    <DeleteDialog
      trigger={
        trigger ?? (
          <Button size="icon" variant="ghost" className="text-muted-foreground hover:text-destructive" aria-label={`Delete ${name}`} title={`Delete this ${WORD[kind]}`}>
            <Trash2 aria-hidden />
          </Button>
        )
      }
      title={`Delete ${name}?`}
      description={`This removes the ${WORD[kind]} for good. Past orders and the audit log are kept. To close it for a while, suspend it instead.`}
      consequences={TAKES[kind]}
      success={`${name} deleted.`}
      onDelete={async (headers) => {
        ensureOk(await remove(kind, id, headers));
        onDeleted?.();
        for (const slug of mallSlugs) void refreshMallPage(slug).catch(() => undefined);
        for (const key of ["owner-directory", "owner-featured", "orgs", "malls", "stores"]) void queryClient.invalidateQueries({ queryKey: [key] });
      }}
    />
  );
}

/** The last panel on an organization's or a mall's page. */
export function DangerZone(props: { kind: "org" | "mall"; id: string; name: string; mallSlugs: string[]; onDeleted: () => void }) {
  if (!useCanDeleteTenants()) return null;
  return (
    <section aria-label="Delete" className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-destructive/[0.07] p-5 sm:p-6">
      <div className="max-w-xl">
        <h2 className="font-display text-[1.0625rem] font-semibold">Delete this {WORD[props.kind]}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Gone for good, with everything in it. Only a platform admin can do this, and it asks for your password.
        </p>
      </div>
      <DeleteTenantButton {...props} trigger={<Button variant="destructive"><Trash2 aria-hidden />Delete {WORD[props.kind]}</Button>} />
    </section>
  );
}
