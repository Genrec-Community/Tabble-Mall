"use client";

import { ShieldAlert, Trash2 } from "lucide-react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authStaffConfirmPassword } from "@/lib/api";
import { ApiError, unwrap } from "@/lib/api-error";

/** The header every delete endpoint asks for: a one-time token from typing the password again. */
export type ConfirmHeaders = { "X-Confirm-Token": string };

/**
 * The one way anything is deleted for good (owner, 2026-12-22): say what goes, ask for the signed-in
 * person's own password, then delete. The server checks the password and hands back a token that
 * works for one delete; `onDelete` sends it along. A wrong password keeps the dialog open.
 */
export function DeleteDialog({
  trigger,
  title,
  description,
  consequences = [],
  confirmLabel = "Delete for good",
  success,
  onDelete,
}: {
  trigger: ReactNode;
  title: string;
  description: string;
  /** What disappears with it, one line each. */
  consequences?: string[];
  confirmLabel?: string;
  /** The toast once it is gone. */
  success: string;
  onDelete: (headers: ConfirmHeaders) => Promise<unknown>;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function change(next: boolean) {
    if (busy) return;
    setOpen(next);
    setPassword("");
    setError(null);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    // A form inside a dialog still bubbles to a form around its trigger.
    e.stopPropagation();
    setBusy(true);
    setError(null);
    try {
      const { confirm_token } = unwrap(await authStaffConfirmPassword({ body: { password } }));
      await onDelete({ "X-Confirm-Token": confirm_token });
      setOpen(false);
      setPassword("");
      toast.success(success);
    } catch (err) {
      setError(err instanceof ApiError ? (err.detail ?? err.title) : "That did not work. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <span className="mx-auto mb-1 flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive sm:mx-0" aria-hidden>
              <Trash2 className="size-5" />
            </span>
            <DialogTitle className="font-display text-xl leading-snug">{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {consequences.length > 0 && (
            <ul className="space-y-1.5 rounded-2xl bg-destructive/5 px-4 py-3 text-sm">
              {consequences.map((c) => (
                <li key={c} className="flex gap-2">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-destructive" />
                  {c}
                </li>
              ))}
            </ul>
          )}
          <div className="space-y-2">
            <Label htmlFor={id}>Your password</Label>
            <Input
              id={id}
              type="password"
              autoComplete="current-password"
              autoFocus
              required
              value={password}
              aria-invalid={!!error}
              aria-describedby={`${id}-note`}
              onChange={(e) => setPassword(e.target.value)}
            />
            {error ? (
              <p id={`${id}-note`} role="alert" className="text-sm font-medium text-destructive">{error}</p>
            ) : (
              <p id={`${id}-note`} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <ShieldAlert className="size-3.5 shrink-0" aria-hidden />
                The password you sign in with. It is asked for every delete.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => change(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="destructive" disabled={busy || !password}>{busy ? "Deleting…" : confirmLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
