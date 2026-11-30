import { useId } from "react";
import { cn } from "@/lib/utils";

/** The MallT mark, after the Tabble brand board v3: an orange-to-red "T" whose stem is a fork,
 * always framed in a circle. Colours come from the theme (--logo-from, --logo-to, --logo-disc,
 * --logo-ring), so it follows the light / dark cream switch. Decorative: the name is always
 * written next to it. */
export function BrandLogo({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden
      className={cn("size-9 shrink-0", className)}
    >
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--logo-from)" />
          <stop offset="1" stopColor="var(--logo-to)" />
        </linearGradient>
      </defs>
      <circle
        cx="24"
        cy="24"
        r="23"
        fill="var(--logo-disc)"
        stroke="var(--logo-ring)"
        strokeWidth="2"
      />
      <g fill={`url(#g${id})`}>
        {/* the T's bar: a wide sweep, rising to the left like a flame */}
        <path d="M9 19.5c0-4.6 3.2-8.2 8-8.6l18.5-1.4c2.3-.2 3.7 1.6 3.1 3.8l-.8 3c-.5 1.8-2 2.9-3.9 2.9H14.6c-2.6 0-4 1.2-5.6 3.7V19.5Z" />
        {/* the fork: three tines, then the handle */}
        <rect x="19.6" y="20.8" width="2.4" height="7.6" rx="1.2" />
        <rect x="23.4" y="20.8" width="2.4" height="7.6" rx="1.2" />
        <rect x="27.2" y="20.8" width="2.4" height="7.6" rx="1.2" />
        <path d="M19.6 27.4h10v1c0 2.6-1.6 4.7-3.6 5.3v6.1c0 1.3-.9 2.3-1.4 2.3s-1.4-1-1.4-2.3v-6.1c-2-.6-3.6-2.7-3.6-5.3v-1Z" />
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
      <span className="font-display text-lg font-semibold tracking-tight">
        MallT
      </span>
    </span>
  );
}
