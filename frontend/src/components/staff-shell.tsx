"use client";

/**
 * The frame every staff dashboard sits in: a sidebar that opens with the place you are in (a
 * switcher to its neighbours, then that place's own sections), a top bar with "Go to…" (Ctrl K),
 * the public page, the look switch and your account, and on phones a tab bar for the pages used
 * all day plus a drawer for the rest. Presentation only; pages keep their own data logic.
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
import { Check, ChevronRight, ChevronsUpDown, ExternalLink, KeyRound, LogOut, Menu, Search, X } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { StoreLogo } from "@/components/customer/store-logo";
import { QuickJump, type JumpItem } from "@/components/quick-jump";
import { ThemeSwitch, useApplyThemeMode } from "@/components/theme-switch";
import { RequireStaff } from "@/components/require-staff";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
  /** One of the (at most four) pages in the phone's tab bar. */
  tab?: boolean;
  /** A shorter name for the tab bar, when the full one does not fit. */
  tabLabel?: string;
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
  /** Its neighbours (the mall's other stores, my other organizations), for the switcher. */
  siblings?: { href: string; label: string; hint?: string }[];
  /** What the neighbours are called, e.g. "Stores in Demo Mall". */
  siblingsLabel?: string;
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

/** Page names have one home: the sidebar. The top bar and the tab bar read them from it. */
function allItems(nav: NavItem[], section: ShellSection | null) {
  return [...(section?.groups.flatMap((g) => g.items) ?? []), ...nav];
}

function Frame({ label, nav, children }: { label: string; nav: NavItem[]; children: ReactNode }) {
  const [section, setSection] = useState<ShellSection | null>(null);
  const [open, setOpen] = useState(false);
  const [jumping, setJumping] = useState(false);
  const pathname = usePathname();
  useApplyThemeMode();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setJumping((on) => !on);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const items = allItems(nav, section);
  const here = items.find((i) => isActive(pathname, i));
  const place = section?.title ?? label;
  const tabs = items.filter((i) => i.tab && i.icon).slice(0, 4);
  const jumps: JumpItem[] = [
    ...(section?.groups.flatMap((g) => g.items.map((i) => ({ ...i, group: section.title }))) ?? []),
    ...(section?.siblings?.map((s) => ({ ...s, group: section.siblingsLabel ?? "Others" })) ?? []),
    ...nav.map((i) => ({ ...i, group: label })),
    { href: "/login/password", label: "Change password", group: "You", icon: KeyRound },
  ];

  const sidebar = <Sidebar label={label} nav={nav} section={section} onNavigate={() => setOpen(false)} />;

  return (
    <SectionContext.Provider value={setSection}>
      <div className="min-h-dvh w-full lg:flex">
        <aside className="sticky top-0 hidden h-dvh w-[17rem] shrink-0 flex-col border-r border-card-edge bg-sidebar-surface lg:flex print:hidden">
          {sidebar}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="topbar sticky top-0 z-30 flex h-14 items-center gap-1.5 border-b border-card-edge px-3 sm:px-6 lg:h-16 lg:px-10 print:hidden">
            <Link href="/" aria-label="MallT home" className="mr-1 flex size-11 items-center justify-center lg:hidden">
              <BrandLogo className="size-9" />
            </Link>
            <p className="flex min-w-0 items-center gap-1.5 text-sm">
              <span className={cn("truncate font-semibold", here && "hidden sm:inline sm:font-medium sm:text-muted-foreground")}>{place}</span>
              {here && (
                <>
                  <ChevronRight className="hidden size-4 shrink-0 text-muted-foreground sm:block" aria-hidden />
                  <span className="truncate font-semibold">{here.label}</span>
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => setJumping(true)}
              className="field ml-auto hidden h-10 w-64 items-center gap-2.5 rounded-full border border-input px-4 text-sm text-muted-foreground hover:text-foreground lg:flex"
            >
              <Search className="size-4" aria-hidden />
              Go to…
              <kbd className="num ml-auto rounded-md bg-secondary px-1.5 text-xs">Ctrl K</kbd>
            </button>
            <button
              type="button"
              onClick={() => setJumping(true)}
              aria-label="Go to a page"
              className="ml-auto flex size-11 items-center justify-center rounded-full hover:bg-accent lg:hidden"
            >
              <Search className="size-5" aria-hidden />
            </button>
            {section?.external && (
              <a
                href={section.external.href}
                target="_blank"
                rel="noreferrer"
                className="btn-quiet btn-motion hidden h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold whitespace-nowrap xl:flex"
              >
                <ExternalLink className="size-4" aria-hidden />
                {section.external.label}
              </a>
            )}
            <ThemeSwitch className="hidden px-0 lg:flex" />
            <AccountMenu />
          </header>

          {open && (
            <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
              <button
                type="button"
                className="absolute inset-0 bg-scrim animate-[fade-in_150ms_ease-out]"
                aria-label="Close menu"
                onClick={() => setOpen(false)}
              />
              <div className="relative flex h-full w-72 max-w-[85vw] flex-col bg-sidebar-surface shadow-xl animate-[slide-in_200ms_ease-out]">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="absolute top-3 right-2 z-10 flex size-11 items-center justify-center rounded-full hover:bg-accent"
                  aria-label="Close menu"
                >
                  <X className="size-5" aria-hidden />
                </button>
                {sidebar}
              </div>
            </div>
          )}

          <main className="mx-auto w-full max-w-7xl flex-1 space-y-7 px-4 pt-5 pb-28 sm:px-6 lg:px-10 lg:pt-8 lg:pb-12 print:max-w-none print:p-0">
            {children}
          </main>
        </div>

        <nav aria-label="Quick pages" className="pb-inset fixed inset-x-0 bottom-0 z-30 border-t border-card-edge bg-card shadow-bar lg:hidden print:hidden">
          <ul className="mx-auto flex max-w-lg">
            {tabs.map((t) => (
              <li key={t.href} className="min-w-0 flex-1">
                <TabLink item={t} active={t === here} />
              </li>
            ))}
            <li className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setOpen(true)}
                aria-label="Open menu"
                className="flex h-16 w-full flex-col items-center justify-center gap-1 text-xs font-semibold text-muted-foreground"
              >
                <Menu className="size-5" aria-hidden />
                {tabs.length > 0 ? "More" : "All pages"}
              </button>
            </li>
          </ul>
        </nav>
      </div>
      {jumping && <QuickJump items={jumps} onClose={() => setJumping(false)} />}
    </SectionContext.Provider>
  );
}

function TabLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon!;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn("flex h-16 flex-col items-center justify-center gap-1 text-xs font-semibold", active ? "text-brand-text" : "text-muted-foreground")}
    >
      <span className={cn("flex h-7 w-14 items-center justify-center rounded-full transition-colors", active && "bg-nav-pill")}>
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="max-w-full truncate px-1">{item.tabLabel ?? item.label}</span>
    </Link>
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
        "flex h-11 items-center gap-3 rounded-2xl px-3.5 text-sm font-medium text-muted-foreground transition-colors",
        "hover:bg-accent hover:text-foreground",
        active && "bg-nav-pill font-semibold text-nav-active-text hover:text-nav-active-text",
      )}
    >
      {Icon && <Icon className="size-[1.125rem] shrink-0" aria-hidden />}
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

/** The card at the top of the sidebar: where you are, and one tap to a neighbour. */
function PlaceSwitcher({ section, onNavigate }: { section: ShellSection; onNavigate: () => void }) {
  const pathname = usePathname();
  const siblings = section.siblings ?? [];
  const card = "surface flex w-full items-center gap-3 rounded-2xl p-2.5 text-left";
  const inside = (
    <>
      <StoreLogo name={section.title} logoUrl={null} size="size-10" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{section.title}</span>
        {section.subtitle && <span className="block truncate text-xs text-muted-foreground">{section.subtitle}</span>}
      </span>
    </>
  );
  if (siblings.length < 2) return <div className={card}>{inside}</div>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn(card, "btn-motion outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")} aria-label={`${section.title}. Switch`}>
        {inside}
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[60vh] w-64 overflow-y-auto rounded-2xl p-1.5">
        {section.siblingsLabel && <DropdownMenuLabel className="text-xs text-muted-foreground">{section.siblingsLabel}</DropdownMenuLabel>}
        {siblings.map((s) => {
          const on = pathname === s.href || pathname.startsWith(`${s.href}/`);
          return (
            <DropdownMenuItem key={s.href} asChild className="min-h-10 rounded-xl">
              <Link href={s.href} onClick={onNavigate}>
                <span className="min-w-0 flex-1 truncate font-medium">{s.label}</span>
                {s.hint && <span className="text-xs text-muted-foreground">{s.hint}</span>}
                {on && <Check className="size-4 text-brand-text" aria-label="You are here" />}
              </Link>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AccountMenu() {
  const { me, logout } = useStaffSession();
  const router = useRouter();
  async function signOut() {
    await logout();
    router.push("/login");
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Your account"
        className="bg-action ml-1 flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-primary-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {(me?.display_name ?? "?").trim().charAt(0).toUpperCase()}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 rounded-2xl p-1.5">
        <DropdownMenuLabel>
          <span className="block truncate">{me?.display_name}</span>
          <span className="block truncate text-xs font-normal text-muted-foreground">{me?.username}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="min-h-10 rounded-xl">
          <Link href="/login/password">
            <KeyRound aria-hidden />
            Change password
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem className="min-h-10 rounded-xl" onSelect={() => void signOut()}>
          <LogOut aria-hidden />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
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
  return (
    <div className="flex h-full min-h-0 flex-col">
      <Link href="/" onClick={onNavigate} className="flex h-16 shrink-0 items-center gap-3 px-5">
        <BrandLogo className="size-10" />
        <span className="flex flex-col leading-tight">
          <span className="font-display text-lg font-bold">MallT</span>
          <span className="text-xs font-medium text-muted-foreground">{label}</span>
        </span>
      </Link>

      <nav aria-label="Dashboard" className="flex-1 overflow-y-auto px-3 pt-2 pb-4">
        {section && (
          <>
            <PlaceSwitcher section={section} onNavigate={onNavigate} />
            {section.groups.map((g, i) => (
              <div key={g.label ?? i} className="mt-4">
                {g.label && <p className="px-3.5 pb-1 text-xs font-semibold text-muted-foreground">{g.label}</p>}
                <ul className="flex flex-col gap-0.5">
                  {g.items.map((n) => (
                    <li key={n.href}>
                      <NavLink item={n} onNavigate={onNavigate} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </>
        )}
        {nav.length > 0 && (
          <ul className={cn("flex flex-col gap-0.5", section && "mt-4 border-t border-card-edge pt-4")}>
            {nav.map((n) => (
              <li key={n.href}>
                <NavLink item={n} onNavigate={onNavigate} />
              </li>
            ))}
          </ul>
        )}
      </nav>

      <div className="flex shrink-0 items-center gap-2 border-t border-card-edge p-3 lg:hidden">
        <ThemeSwitch withLabel className="btn-quiet flex-1" />
        {section?.external && (
          <a href={section.external.href} target="_blank" rel="noreferrer" className="btn-quiet flex h-11 flex-1 items-center justify-center gap-2 rounded-full text-sm font-medium">
            <ExternalLink className="size-4" aria-hidden />
            Public page
          </a>
        )}
      </div>
    </div>
  );
}
