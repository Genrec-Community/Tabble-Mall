import { useId } from "react";

/** The flowing waves of the brand board, coming in from the right corners of a `.hero` card:
 * plum, then spice red, then saffron on top. Decorative only; colours are --wave-1..4 in
 * theme.css. */
export function HeroWaves() {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      aria-hidden
      viewBox="0 0 800 300"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 -z-10 size-full"
    >
      <defs>
        <linearGradient id={`a${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--wave-3)" />
          <stop offset="1" stopColor="var(--wave-4)" />
        </linearGradient>
        <linearGradient id={`b${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="var(--wave-1)" />
          <stop offset="1" stopColor="var(--wave-2)" />
        </linearGradient>
        <linearGradient id={`c${id}`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="var(--wave-1)" />
          <stop offset="1" stopColor="var(--wave-3)" />
        </linearGradient>
      </defs>
      <path d="M455 0c70 62 150 34 215 70s85 62 130 60V0Z" fill={`url(#a${id})`} />
      <path d="M545 0c60 46 120 22 170 48s58 40 85 38V0Z" fill={`url(#b${id})`} />
      <path d="M640 0c44 28 84 12 118 28s28 20 42 20V0Z" fill="var(--wave-1)" opacity="0.55" />
      <path d="M590 300c60-58 120-34 160-66s38-34 50-36v102Z" fill={`url(#c${id})`} opacity="0.9" />
      <path d="M690 300c36-30 70-22 92-40s12-14 18-16v56Z" fill="var(--wave-4)" opacity="0.85" />
    </svg>
  );
}
