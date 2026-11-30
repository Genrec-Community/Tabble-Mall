import { cn } from "@/lib/utils";

/** The MallT mark: a "T" whose stem is a fork (after the Tabble identity board), always in a
 * circle. Colours come from the theme (--brand, --brand-2, --background). Decorative: the name is
 * always written next to it. */
export function BrandLogo({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(140deg,var(--brand-2),var(--brand)_70%)] text-[var(--theme-color)] shadow-[0_4px_12px_-4px_var(--primary-shadow)]",
        className,
      )}
    >
      <svg viewBox="0 0 48 48" className="size-[68%]" fill="currentColor">
        {/* the T's bar, with a small upward sweep on the right */}
        <path d="M8 15.5c0-2.5 1.8-4.2 4.4-4.4L36.2 9.6c2.6-.2 4.2 1.5 3.6 3.9l-.5 2.1c-.4 1.6-1.8 2.6-3.4 2.6H11.6C9.6 18.2 8 17.2 8 15.5Z" />
        {/* the fork: four tines, then the handle */}
        <rect x="18.6" y="19.4" width="2" height="8" rx="1" />
        <rect x="21.9" y="19.4" width="2" height="8" rx="1" />
        <rect x="25.2" y="19.4" width="2" height="8" rx="1" />
        <rect x="28.5" y="19.4" width="2" height="8" rx="1" />
        <path d="M18.6 26.2h11.9v1.4c0 2.6-1.7 4.6-4 5.3v6.4c0 1.3-1 2.3-2 2.3s-2-1-2-2.3v-6.4c-2.3-.7-3.9-2.7-3.9-5.3v-1.4Z" />
      </svg>
    </span>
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
      <span className="text-lg font-extrabold tracking-tight">
        Mall<span className="text-brand-text">T</span>
      </span>
    </span>
  );
}
