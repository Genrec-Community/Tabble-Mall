import { cn } from "@/lib/utils";

/** The MallT mark, after the Tabble brand board: a round disc with horizontal bands and a fork
 * (a "T" for the platform, a fork for food). Always a circle. Colours come from the theme
 * (--logo-bg, --logo-fg), so it flips with the light / dark cream switch. Decorative: the name is
 * always written next to it. */
export function BrandLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden
      className={cn("size-9 shrink-0 text-[var(--logo-fg)]", className)}
    >
      <circle cx="24" cy="24" r="24" fill="var(--logo-bg)" />
      <g fill="currentColor">
        {/* the dome: a band following the top of the disc */}
        <path d="M24 8.5c-8.2 0-14.9 6.3-15.5 14.3h4.2C13.3 17.1 18.1 12.7 24 12.7s10.7 4.4 11.3 10.1h4.2C38.9 14.8 32.2 8.5 24 8.5Z" />
        {/* the T's bar, and a second, shorter band below it on the left */}
        <rect x="4" y="22.8" width="36" height="3.6" rx="1.8" />
        <rect x="4" y="29.2" width="15" height="3.2" rx="1.6" />
        {/* the fork: three tines over the bar, then the handle */}
        <rect x="23" y="17.6" width="2.2" height="8" rx="1.1" />
        <rect x="27" y="17.6" width="2.2" height="8" rx="1.1" />
        <rect x="31" y="17.6" width="2.2" height="8" rx="1.1" />
        <path d="M23 25.2h10.2v1.2c0 2.3-1.5 4.2-3.5 4.8v8.3c0 1.2-.9 2-1.6 2s-1.6-.8-1.6-2v-8.3c-2-.6-3.5-2.5-3.5-4.8v-1.2Z" />
      </g>
    </svg>
  );
}

/** The mark with the name, for headers. */
export function BrandLockup({
  className,
  logoClassName,
}: {
  className?: string;
  logoClassName?: string;
}) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <BrandLogo className={logoClassName} />
      <span className="font-display text-lg font-bold tracking-tight">
        MallT
      </span>
    </span>
  );
}
