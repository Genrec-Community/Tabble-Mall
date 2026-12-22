"use client";

import { CornerDownLeft, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ComponentType, type KeyboardEvent } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface JumpItem {
  href: string;
  label: string;
  /** Where it lives: "This store", "Stores", ... */
  group: string;
  hint?: string;
  icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}

/** Items with every typed word in their name, group or hint; names that start with it come first. */
export function matchJump(items: JumpItem[], query: string): JumpItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = items.filter((i) => {
    const text = `${i.label} ${i.group} ${i.hint ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  if (words.length === 0) return hits;
  const starts = (i: JumpItem) => (i.label.toLowerCase().startsWith(words[0]) ? 0 : 1);
  return hits.sort((a, b) => starts(a) - starts(b));
}

/** "Go to…": type a few letters, press Enter. Opens with Ctrl K (⌘ K on a Mac) or the search box. */
export function QuickJump({ items, onClose }: { items: JumpItem[]; onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const shown = useMemo(() => matchJump(items, query), [items, query]);
  const current = Math.min(at, Math.max(0, shown.length - 1));

  function go(item: JumpItem | undefined) {
    if (!item) return;
    onClose();
    router.push(item.href);
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      go(shown[current]);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (current + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % Math.max(1, shown.length);
      setAt(next);
      document.getElementById(`jump-${next}`)?.scrollIntoView({ block: "nearest" });
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className="top-[12vh] translate-y-0 gap-0 overflow-hidden rounded-3xl p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Go to a page</DialogTitle>
        <DialogDescription className="sr-only">Type part of a page or store name, then press Enter.</DialogDescription>
        <div className="flex items-center gap-3 border-b border-card-edge px-5">
          <Search className="size-5 shrink-0 text-brand-text" aria-hidden />
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls="jump-list"
            aria-activedescendant={shown.length ? `jump-${current}` : undefined}
            aria-label="Go to a page or store"
            placeholder="Go to a page or store"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setAt(0);
            }}
            onKeyDown={onKeyDown}
            className="h-16 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
        </div>
        <ul id="jump-list" role="listbox" aria-label="Pages" className="max-h-[50vh] overflow-y-auto p-2">
          {shown.length === 0 && <li className="px-4 py-10 text-center text-sm text-muted-foreground">Nothing with that name.</li>}
          {shown.map((item, i) => (
            <li key={`${item.group}:${item.href}`} role="presentation">
              {!query && (i === 0 || shown[i - 1].group !== item.group) && (
                <p className="px-3 pt-3 pb-1 text-xs font-semibold text-muted-foreground">{item.group}</p>
              )}
              <div
                id={`jump-${i}`}
                role="option"
                aria-selected={i === current}
                onMouseMove={() => setAt(i)}
                onClick={() => go(item)}
                className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl px-3", i === current && "bg-accent")}
              >
                <span className="well flex size-8 shrink-0 items-center justify-center rounded-full">
                  {item.icon ? <item.icon className="size-4" aria-hidden /> : <CornerDownLeft className="size-3.5" aria-hidden />}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.label}</span>
                {(item.hint || query) && <span className="max-w-[45%] truncate text-xs text-muted-foreground">{item.hint ?? item.group}</span>}
              </div>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
