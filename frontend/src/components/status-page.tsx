import type { ReactNode } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { HeroWaves } from "@/components/hero";
import { ThemeMode } from "@/components/theme-switch";

/** A whole-page message in the brand's hero card: page not found, something broke. */
export function StatusPage({
  eyebrow,
  title,
  children,
  actions,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <main className="flex min-h-dvh w-full items-center justify-center p-4">
      <ThemeMode />
      <div className="hero gilt w-full max-w-lg rounded-3xl px-6 py-10 sm:px-10 sm:py-12">
        <HeroWaves />
        <div className="flex items-center gap-3">
          <BrandLogo className="size-11" />
          <span className="font-display text-xl font-semibold tracking-tight">MallT</span>
        </div>
        <div className="mt-10 max-w-sm space-y-2">
          {eyebrow && <p className="text-sm font-semibold text-brand-text">{eyebrow}</p>}
          <h1 className="font-display text-[2rem] leading-tight font-semibold tracking-tight">{title}</h1>
          {children && <div className="hero-soft text-sm">{children}</div>}
        </div>
        {actions && <div className="mt-8 flex flex-wrap items-center gap-3">{actions}</div>}
      </div>
    </main>
  );
}
