import { cn } from "@/lib/utils";

/** Swiggy's required attribution (their brand guidelines, 2026-10-09): the square logo, then the
 * exact words, kept together beside whatever Swiggy powers, from the restaurant list to the order
 * status. The logo is decorative because the words sit next to it. Never recolour or restyle it. */
export function PoweredBySwiggy({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 p-2", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- Swiggy's own artwork, served as is */}
      <img src="/brand/swiggy-square.jpg" alt="" width={32} height={32} className="size-8 shrink-0 rounded-[20%]" />
      <span className="text-base font-medium whitespace-nowrap text-foreground">Powered by Swiggy</span>
    </span>
  );
}
