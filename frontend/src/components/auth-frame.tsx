import { ChefHat, QrCode, Store } from "lucide-react";
import type { ReactNode } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { HeroWaves } from "@/components/hero";
import { ThemeMode, ThemeSwitch } from "@/components/theme-switch";

/** Two-panel frame for the staff sign-in pages (after Tabble's sign-in): brand on the left on
 * wide screens, the form on the right. */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh w-full bg-background lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <ThemeMode />
      <aside className="hero gilt hidden p-12 lg:m-4 lg:flex lg:flex-col lg:rounded-3xl">
        <HeroWaves />
        <div className="relative flex items-center gap-3">
          <BrandLogo className="size-11" />
          <span className="font-display text-xl font-semibold tracking-tight">MallT</span>
        </div>
        <div className="relative mt-auto max-w-md space-y-6">
          <h2 className="font-display text-[2.75rem] leading-[1.1] font-semibold tracking-tight">
            One QR for the whole food court.
          </h2>
          <ul className="hero-soft space-y-4 text-sm">
            <li className="flex gap-3">
              <QrCode className="mt-0.5 size-5 shrink-0 text-brand-text" aria-hidden />
              Customers order from every restaurant and pay once.
            </li>
            <li className="flex gap-3">
              <ChefHat className="mt-0.5 size-5 shrink-0 text-brand-text" aria-hidden />
              Each kitchen sees only its own orders, live, with the ticket printed.
            </li>
            <li className="flex gap-3">
              <Store className="mt-0.5 size-5 shrink-0 text-brand-text" aria-hidden />
              Owners see sales, menus and teams for every store and mall.
            </li>
          </ul>
        </div>
        <p className="hero-soft relative mt-12 text-xs">Staff dashboard</p>
      </aside>
      <main className="relative flex items-center justify-center p-4 sm:p-8">
        <ThemeSwitch className="absolute top-4 right-4 text-muted-foreground hover:text-foreground" />
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <BrandLogo />
            <span className="font-display text-lg font-semibold tracking-tight">MallT</span>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
