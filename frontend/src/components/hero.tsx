/** The soft organic waves inside a `.hero` band (after the brand board's flowing shapes).
 * Decorative only; colour comes from --hero-wave in theme.css. */
export function HeroWaves() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 800 300"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 -z-10 size-full"
      fill="var(--hero-wave)"
    >
      <path d="M0 210c110-60 210-70 330-30s230 60 470-50v170H0Z" />
      <path d="M0 250c140-50 260-40 380-10s250 30 420-40v100H0Z" />
      <path d="M520 0c40 70 130 110 280 90V0Z" />
    </svg>
  );
}
