"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

/** Light cream or dark cream (see app/theme.css), one choice per device for the whole site,
 * customer pages and dashboards alike. A tiny external store, so every switch on the page stays in
 * step and the choice is read without a setState-in-effect. */
/* "-2": the looks were redone on 2026-11-30, so every device starts again on light cream. */
const KEY = "mallt-theme-2";
const DEEP_CLASS = "theme-deep";
const listeners = new Set<() => void>();
/** The choice made on this page load, for when storage is blocked and cannot remember it. */
let picked: "light" | "deep" | null = null;

function readDeep(): boolean {
  let saved: string | null = picked;
  try {
    saved = localStorage.getItem(KEY) ?? saved;
  } catch {
    /* storage blocked: use the default */
  }
  return saved === "deep";
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function useThemeMode() {
  const deep = useSyncExternalStore(subscribe, readDeep, () => false);
  function toggle() {
    picked = deep ? "light" : "deep";
    try {
      localStorage.setItem(KEY, picked);
    } catch {
      /* not remembered; fine */
    }
    listeners.forEach((l) => l());
  }
  return { deep, toggle };
}

/** Puts the chosen look on <html> while mounted (dialogs render in a portal, so the class must sit
 * on the root). Mount once per surface: the staff shell and the customer pages each do. */
export function useApplyThemeMode() {
  const { deep } = useThemeMode();
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle(DEEP_CLASS, deep);
    return () => root.classList.remove(DEEP_CLASS);
  }, [deep]);
}

/** The sun/moon button. `withLabel` shows the words too (the staff sidebar has room). */
export function ThemeSwitch({
  withLabel = false,
  className,
}: {
  withLabel?: boolean;
  className?: string;
}) {
  const { deep, toggle } = useThemeMode();
  const label = deep ? "Light cream" : "Dark cream";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={deep}
      aria-label={withLabel ? undefined : `Switch to ${label.toLowerCase()}`}
      title={`Switch to ${label.toLowerCase()}`}
      className={cn(
        "flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3 text-sm font-medium hover:bg-accent",
        className,
      )}
    >
      {deep ? (
        <Sun className="size-4" aria-hidden />
      ) : (
        <Moon className="size-4" aria-hidden />
      )}
      {withLabel && label}
    </button>
  );
}

/** Applies the chosen look on pages that have no shell of their own (sign-in, page not found). */
export function ThemeMode() {
  useApplyThemeMode();
  return null;
}
