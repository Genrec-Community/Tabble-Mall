/**
 * Building blocks for the staff dashboards, after Tabble's admin screens: a page header, white
 * panels, stat tiles, status pills and empty states. Presentation only.
 */

import type { ComponentType, ReactNode } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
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
      <div className="hero gilt settle flex flex-wrap items-end justify-between gap-x-6 gap-y-4 rounded-3xl px-5 py-6 sm:px-8 sm:py-8">
        <HeroWaves />
        <div className="min-w-0 space-y-1.5">
          {eyebrow && <p className="hero-soft text-xs font-semibold ">{eyebrow}</p>}
          <h1 className="font-display text-[1.75rem] leading-[1.12] font-bold tracking-tight sm:text-[2.375rem]">{title}</h1>
          {description && <div className="hero-soft max-w-2xl text-sm">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 space-y-1">
        {eyebrow && <p className="text-xs font-semibold text-muted-foreground ">{eyebrow}</p>}
        <h1 className="font-display text-[2rem] leading-[1.15] font-semibold tracking-tight">{title}</h1>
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
    <section className={cn("surface min-w-0 rounded-3xl text-card-foreground", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 sm:px-6">
          <div className="min-w-0">
            {title && <h2 className="font-display text-[1.0625rem] font-semibold">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={bodyClassName ?? "p-5 sm:p-6"}>{children}</div>
    </section>
  );
}

export function StatTile({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
  change,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: Icon;
  /** Percent against the period before; null or undefined shows nothing. */
  change?: number | null;
  tone?: "default" | "attention" | "good";
}) {
  return (
    <div className="surface min-w-0 rounded-3xl p-4 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        {Icon && (
          <span
            className={cn(
              "flex size-11 items-center justify-center rounded-full",
              tone === "default" && "well",
              tone === "attention" && "bg-action text-primary-foreground",
              tone === "good" && "bg-status-ready/10 text-status-ready",
            )}
          >
            <Icon className="size-5" aria-hidden />
          </span>
        )}
      </div>
      <p className="mt-3 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 sm:mt-4">
        <span className="font-display text-2xl leading-none font-bold tracking-tight sm:text-[2.125rem]">{value}</span>
        {change != null && <Change percent={change} />}
      </p>
      {hint && <p className="mt-2 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** "+12%" with an arrow: up is green, down is red, and the sign says it without the colour. */
export function Change({ percent }: { percent: number }) {
  const Icon = percent < 0 ? TrendingDown : TrendingUp;
  return (
    <span className={cn("num inline-flex items-center gap-1 text-sm font-semibold", percent < 0 ? "text-destructive" : "text-status-ready")}>
      <Icon className="size-3.5" aria-hidden />
      {percent > 0 ? "+" : percent < 0 ? "−" : ""}
      {Math.abs(percent)}%
    </span>
  );
}

/** A small set of choices where one is always on: a period, a view. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("chip inline-flex rounded-full p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors",
            o.value === value ? "bg-nav-pill" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Grey blocks in the shape of a dashboard while its numbers load. */
export function DashSkeleton() {
  const block = "animate-pulse rounded-3xl bg-muted";
  return (
    <div role="status" aria-label="Loading" className="space-y-6">
      <div className={cn(block, "h-36")} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={cn(block, "h-32")} />
        ))}
      </div>
      <div className={cn(block, "h-72")} />
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children }: { icon?: Icon; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-muted/50 px-6 py-10 text-center">
      {Icon && (
        <span className="well flex size-12 items-center justify-center rounded-full">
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
