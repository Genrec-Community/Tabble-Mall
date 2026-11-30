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
      className={cn("size-11 shrink-0", className)}
    >
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="var(--logo-from)" />
          <stop offset="1" stopColor="var(--logo-to)" />
        </linearGradient>
        <linearGradient id={`s${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--logo-to)" />
          <stop offset="1" stopColor="var(--logo-from)" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="23" fill="var(--logo-disc)" stroke="var(--logo-ring)" strokeWidth="1.5" />
      {/* the T's bar: a thick sweep that tapers down to the left, saffron into spice red */}
      <path
        fill={`url(#g${id})`}
        d="M21 10.5h15a2.8 2.8 0 0 1 2.800 2.800v1.200a5 5 0 0 1-5 5H20.500c-4.300 0-7 1.200-10 4.700-.500.600-1.400.200-1.300-.600C10.100 15.700 14.500 10.500 21 10.500Z"
      />
      {/* the stem, cut on a slant at the foot */}
      <path
        fill={`url(#s${id})`}
        d="M18.800 21.300h9.900v12.200c0 1.100-.500 2.100-1.300 2.800l-5.700 4.600c-1.200.900-2.900.100-2.900-1.400Z"
      />
      {/* the fork, cut out of the stem */}
      <path
        fill="var(--logo-disc)"
        d="M21 23.600c0-.300.300-.500.500-.500s.500.200.500.500v3.100h1.200v-3.100c0-.300.300-.500.550-.500s.550.200.550.500v3.100h1.200v-3.100c0-.300.200-.500.500-.500s.500.200.500.500v4c0 1.400-.800 2.500-2 2.900v4.300c0 .450-.350.800-.750.800s-.750-.350-.750-.800v-4.300c-1.200-.400-2-1.500-2-2.900Z"
      />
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
      <span className="font-display text-xl font-bold">
        MallT
      </span>
    </span>
  );
}
