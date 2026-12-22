import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** A plain <select>: accessible and dependable while the UI is still functional-first. */
export function NativeSelect({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "field h-10 w-full rounded-xl border border-input px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
