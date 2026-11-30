/**
 * Building blocks for the staff dashboards, after Tabble's admin screens: a page header, white
 * panels, stat tiles, status pills and empty states. Presentation only.
 */

import type { ComponentType, ReactNode } from "react";
import { HeroWaves } from "@/components/hero";
import { cn } from "@/lib/utils";

type Icon = ComponentType<{ className?: string; "aria-hidden"?: boolean }>;

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  hero = false,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  /** The brand gradient band, for a dashboard's landing page. */
  hero?: boolean;
}) {
  if (hero) {
    return (
      <div className="hero flex flex-wrap items-end justify-between gap-x-6 gap-y-4 rounded-3xl px-6 py-7 sm:px-8 sm:py-8">
        <HeroWaves />
        <div className="min-w-0 space-y-1.5">
          {eyebrow && <p className="hero-soft text-xs font-semibold tracking-wider uppercase">{eyebrow}</p>}
          <h1 className="font-display text-[2rem] leading-tight font-bold tracking-tight sm:text-[2.25rem]">{title}</h1>
          {description && <div className="hero-soft max-w-2xl text-sm">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 space-y-1">
        {eyebrow && <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{eyebrow}</p>}
        <h1 className="font-display text-[1.875rem] leading-tight font-bold tracking-tight">{title}</h1>
        {description && <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("surface rounded-2xl text-card-foreground", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-card-edge px-5 py-4">
          <div className="min-w-0">
            {title && <h2 className="font-display text-base font-semibold">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn("p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

export function StatTile({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: Icon;
  tone?: "default" | "attention" | "good";
}) {
  return (
    <div className="surface lift rounded-2xl p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        {Icon && (
          <span
            className={cn(
              "flex size-10 items-center justify-center rounded-xl bg-secondary text-muted-foreground",
              tone === "attention" && "bg-action text-primary-foreground shadow-gold",
              tone === "good" && "bg-status-ready/10 text-status-ready",
            )}
          >
            <Icon className="size-5" aria-hidden />
          </span>
        )}
      </div>
      <p className="font-display mt-3 text-[1.75rem] leading-none font-bold tracking-tight">{value}</p>
      {hint && <p className="mt-2 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children }: { icon?: Icon; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed bg-muted/40 px-6 py-10 text-center">
      {Icon && (
        <span className="flex size-10 items-center justify-center rounded-full bg-card text-muted-foreground shadow-sm">
          <Icon className="size-5" aria-hidden />
        </span>
      )}
      <p className="text-sm font-medium">{title}</p>
      {children && <div className="max-w-sm text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

const PILL: Record<string, string> = {
  new: "bg-status-new-fill text-white",
  accepted: "bg-secondary text-status-accepted ring-1 ring-inset ring-border",
  preparing: "bg-status-preparing-fill/15 text-status-preparing",
  ready: "bg-status-ready-fill/15 text-status-ready",
  neutral: "bg-secondary text-muted-foreground",
  bad: "bg-destructive/10 text-destructive",
  good: "bg-status-ready-fill/15 text-status-ready",
  hero: "hero-chip",
};

/** A status label. State is never colour alone: the text says it too. */
export function Pill({ tone = "neutral", children }: { tone?: keyof typeof PILL; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", PILL[tone])}>
      {children}
    </span>
  );
}
