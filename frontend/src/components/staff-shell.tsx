"use client";

/**
 * The frame every staff dashboard sits in, after Tabble's admin shell: a sidebar with the area's
 * links (and, inside a store or an organization, that place's own sections), an account footer,
 * and on phones a top bar with a drawer. Presentation only; pages keep their own data logic.
 *
 * Scoped layouts (a store, an organization) register their sections with `useShellSection`
 * instead of drawing a tab row, so there is one navigation in one place.
 */

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ComponentType,
  type Dispatch,
  type SetStateAction,
  type ReactNode,
} from "react";
import { KeyRound, LogOut, Menu, X } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeSwitch, useApplyThemeMode } from "@/components/theme-switch";
import { RequireStaff } from "@/components/require-staff";
import type { Area } from "@/lib/auth/home";
import { StaffSessionProvider, useStaffSession } from "@/lib/auth/staff-session";
import { cn } from "@/lib/utils";

type Icon = ComponentType<{ className?: string; "aria-hidden"?: boolean }>;

export interface NavItem {
  href: string;
  label: string;
  icon?: Icon;
  /** Highlight for every path under href, not just href itself. */
  prefix?: boolean;
}

export interface NavGroup {
  label?: string;
  items: NavItem[];
}

/** A store's or organization's own sections, shown under the area links. */
export interface ShellSection {
  title: string;
  subtitle?: string;
  groups: NavGroup[];
  /** An outward link, e.g. the store's public page. */
  external?: { href: string; label: string };
}

const SectionContext = createContext<Dispatch<SetStateAction<ShellSection | null>>>(() => {});

/** Register this page's sections in the sidebar while it is mounted. */
export function useShellSection(section: ShellSection | null) {
  const set = useContext(SectionContext);
  const key = JSON.stringify(section, (k, v) => (k === "icon" ? undefined : v));
  useEffect(() => {
    const mine = section;
    set(mine);
    // Clear only our own registration, never one another page has put there since.
    return () => set((cur) => (cur === mine ? null : cur));
    // The key captures everything visible; icons are stable module constants.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, set]);
}

const AREA_LABEL: Record<Area, string> = {
  platform: "Platform owner",
  org: "Organization",
  store: "Store",
};

/** Session + access check + the dashboard frame, shared by the admin, org and store dashboards. */
export function StaffShell({
  area,
  title,
  nav = [],
  children,
}: {
  area: Area;
  title?: string;
  nav?: NavItem[];
  children: ReactNode;
}) {
  return (
    <StaffSessionProvider>
      <RequireStaff area={area}>
        <Frame label={title ?? AREA_LABEL[area]} nav={nav}>
          {children}
        </Frame>
      </RequireStaff>
    </StaffSessionProvider>
  );
}

function Frame({ label, nav, children }: { label: string; nav: NavItem[]; children: ReactNode }) {
  const [section, setSection] = useState<ShellSection | null>(null);
  const [open, setOpen] = useState(false);
  useApplyThemeMode();

  const sidebar = (
    <Sidebar label={label} nav={nav} section={section} onNavigate={() => setOpen(false)} />
  );

  return (
    <SectionContext.Provider value={setSection}>
      <div className="min-h-dvh w-full bg-background lg:flex">
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-card-edge bg-sidebar-surface lg:flex print:hidden">
          {sidebar}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-sidebar/95 px-3 backdrop-blur lg:hidden print:hidden">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="flex size-11 items-center justify-center rounded-md hover:bg-accent"
              aria-label="Open menu"
            >
              <Menu className="size-5" aria-hidden />
            </button>
            <BrandLogo />
            <span className="truncate text-sm font-semibold">{section?.title ?? label}</span>
          </header>

          {open && (
            <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
              <button
                type="button"
                className="absolute inset-0 bg-scrim animate-[fade-in_150ms_ease-out]"
                aria-label="Close menu"
                onClick={() => setOpen(false)}
              />
              <div className="relative flex h-full w-72 max-w-[85vw] flex-col border-r bg-sidebar shadow-xl animate-[slide-in_200ms_ease-out]">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="absolute top-3 right-2 flex size-10 items-center justify-center rounded-md hover:bg-accent"
                  aria-label="Close menu"
                >
                  <X className="size-5" aria-hidden />
                </button>
                {sidebar}
              </div>
            </div>
          )}

          <main className="mx-auto w-full max-w-6xl flex-1 space-y-7 px-4 py-6 sm:px-6 lg:px-10 lg:py-10 print:max-w-none print:p-0">
            {children}
          </main>
        </div>
      </div>
    </SectionContext.Provider>
  );
}

function isActive(pathname: string, item: NavItem) {
  return pathname === item.href || (!!item.prefix && pathname.startsWith(item.href + "/"));
}

function NavLink({ item, onNavigate }: { item: NavItem; onNavigate: () => void }) {
  const pathname = usePathname();
  const active = isActive(pathname, item);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-10 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-muted-foreground transition-colors",
        "hover:bg-accent hover:text-foreground",
        active && "bg-nav-pill font-semibold text-nav-active-text hover:text-nav-active-text",
      )}
    >
      {Icon && <Icon className="size-4 shrink-0" aria-hidden />}
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

function Sidebar({
  label,
  nav,
  section,
  onNavigate,
}: {
  label: string;
  nav: NavItem[];
  section: ShellSection | null;
  onNavigate: () => void;
}) {
  const { me, logout } = useStaffSession();
  const router = useRouter();

  async function signOut() {
    await logout();
    router.push("/login");
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Link href="/" onClick={onNavigate} className="flex h-16 shrink-0 items-center gap-3 border-b px-5">
        <BrandLogo />
        <span className="flex flex-col leading-tight">
          <span className="font-display text-base font-semibold tracking-tight">MallT</span>
          <span className="text-xs font-medium text-muted-foreground">{label}</span>
        </span>
      </Link>

      <nav aria-label="Dashboard" className="flex-1 overflow-y-auto px-3 py-4">
        {nav.length > 0 && (
          <ul className="flex flex-col gap-0.5">
            {nav.map((n) => (
              <li key={n.href}>
                <NavLink item={n} onNavigate={onNavigate} />
              </li>
            ))}
          </ul>
        )}

        {section && (
          <div className={cn(nav.length > 0 && "mt-5 border-t pt-4")}>
            <div className="px-3 pb-2">
              <p className="truncate text-sm font-semibold">{section.title}</p>
              {section.subtitle && <p className="truncate text-xs text-muted-foreground">{section.subtitle}</p>}
            </div>
            {section.groups.map((g, i) => (
              <div key={g.label ?? i} className="mt-3 first:mt-1">
                {g.label && (
                  <p className="px-3 pb-1 text-[0.8125rem] font-semibold text-muted-foreground ">
                    {g.label}
                  </p>
                )}
                <ul className="flex flex-col gap-0.5">
                  {g.items.map((n) => (
                    <li key={n.href}>
                      <NavLink item={n} onNavigate={onNavigate} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {section.external && (
              <a
                href={section.external.href}
                target="_blank"
                rel="noreferrer"
                className="mt-3 flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                {section.external.label} ↗
              </a>
            )}
          </div>
        )}
      </nav>

      <div className="shrink-0 border-t p-3">
        <div className="flex items-center gap-3 px-2 pb-2">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold"
            aria-hidden
          >
            {(me?.display_name ?? "?").trim().charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{me?.display_name}</span>
            <span className="block truncate text-xs text-muted-foreground">{me?.username}</span>
          </span>
          <ThemeSwitch className="size-9 justify-center rounded-full px-0 text-muted-foreground hover:text-foreground" />
        </div>
        <div className="flex gap-1">
          <Link
            href="/login/password"
            onClick={onNavigate}
            className="flex h-9 flex-1 items-center justify-center gap-2 rounded-md text-xs font-medium whitespace-nowrap text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <KeyRound className="size-3.5" aria-hidden />
            Change password
          </Link>
          <button
            type="button"
            onClick={signOut}
            className="flex h-9 flex-1 items-center justify-center gap-2 rounded-md text-xs font-medium whitespace-nowrap text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <LogOut className="size-3.5" aria-hidden />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
