import { ChefHat, QrCode, Store } from "lucide-react";
import type { ReactNode } from "react";

/** Two-panel frame for the staff sign-in pages (after Tabble's sign-in): brand on the left on
 * wide screens, the form on the right. */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh w-full bg-background lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden overflow-hidden bg-ink p-12 text-white lg:flex lg:flex-col">
        <div
          className="pointer-events-none absolute -top-40 -left-40 size-[32rem] rounded-full bg-brand/25 blur-3xl"
          aria-hidden
        />
        <div className="relative flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-brand font-display text-xl font-semibold">M</span>
          <span className="text-xl font-bold tracking-tight">MallT</span>
        </div>
        <div className="relative mt-auto max-w-md space-y-6">
          <h2 className="font-display text-[2.75rem] leading-[1.1] font-semibold tracking-tight">
            One QR for the whole food court.
          </h2>
          <ul className="space-y-4 text-sm text-white/75">
            <li className="flex gap-3">
              <QrCode className="mt-0.5 size-5 shrink-0 text-brand-glow" aria-hidden />
              Customers order from every restaurant and pay once.
            </li>
            <li className="flex gap-3">
              <ChefHat className="mt-0.5 size-5 shrink-0 text-brand-glow" aria-hidden />
              Each kitchen sees only its own orders, live, with the ticket printed.
            </li>
            <li className="flex gap-3">
              <Store className="mt-0.5 size-5 shrink-0 text-brand-glow" aria-hidden />
              Owners see sales, menus and teams for every store and mall.
            </li>
          </ul>
        </div>
        <p className="relative mt-12 text-xs text-white/40">Staff dashboard</p>
      </aside>
      <main className="flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary font-display text-lg font-semibold text-primary-foreground">M</span>
            <span className="text-lg font-bold tracking-tight">MallT</span>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
