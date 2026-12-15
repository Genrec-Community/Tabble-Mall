import { Bike, ChevronRight } from "lucide-react";
import Link from "next/link";
import { PoweredBySwiggy } from "@/components/customer/swiggy-badge";

/** The mall page's way in to delivery, shown only while the owner's switch is on. */
export function SwiggyEntry({ mallSlug }: { mallSlug: string }) {
  return (
    <Link
      href={`/m/${mallSlug}/delivery`}
      className="lux-card lift flex min-h-16 items-center gap-3 rounded-3xl px-4 py-3"
    >
      <span className="well flex size-11 shrink-0 items-center justify-center rounded-full">
        <Bike className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Not at the mall? Get it delivered</span>
        <span className="block text-sm text-muted-foreground">Order food with Swiggy, right here.</span>
      </span>
      <PoweredBySwiggy className="hidden sm:inline-flex" />
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}
