"use client";

import {
  BarChart3,
  ClipboardList,
  LayoutDashboard,
  MessageSquareText,
  Printer,
  ReceiptText,
  Settings,
  TicketPercent,
  UsersRound,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useShellSection, type NavGroup } from "@/components/staff-shell";
import { useStoreScope } from "@/components/store/use-store-scope";
import { mallsGetMall, storesListStores } from "@/lib/api";
import { unwrap } from "@/lib/api-error";
import { useStaffSession } from "@/lib/auth/staff-session";
import { useFeatures } from "@/lib/features";

/** The store's sections, shown in the dashboard sidebar (grouped as Tabble's admin groups them). */
export function StoreTabs() {
  const { storeId, store, scope } = useStoreScope();
  const { me, can } = useStaffSession();
  const features = useFeatures();
  const base = `/store/${storeId}`;
  const mall = useQuery({
    queryKey: ["mall", store?.mall_id],
    queryFn: async () => unwrap(await mallsGetMall({ path: { mall_id: store!.mall_id } })),
    enabled: !!store?.mall_id,
  });

  // The mall's other stores, for people who run more than this one.
  const siblings = useQuery({
    queryKey: ["stores", store?.mall_id],
    queryFn: async () => unwrap(await storesListStores({ path: { mall_id: store!.mall_id } })),
    // A store's own team only ever sees its store; asking would just be refused.
    enabled: !!store?.mall_id && !!me?.grants.some((g) => g.scope_type !== "store"),
    retry: false,
  });

  const s = !!scope;
  const groups: NavGroup[] = [
    {
      items: [
        { href: base, label: "Overview", icon: LayoutDashboard, tab: true, show: true },
        { href: `${base}/orders`, label: "Orders", icon: ClipboardList, tab: true, show: s && can("store.order.read", scope) },
        { href: `${base}/menu`, label: "Menu", icon: UtensilsCrossed, tab: true, show: s && can("store.product.read", scope) },
        { href: `${base}/offers`, label: "Offers", icon: TicketPercent, show: s && can("store.product.read", scope) && features.on("offers") },
        { href: `${base}/reviews`, label: "Reviews", icon: MessageSquareText, show: s && can("store.order.read", scope) && features.on("reviews") },
      ],
    },
    {
      label: "Money",
      items: [
        { href: `${base}/reports`, label: "Sales report", tabLabel: "Sales", icon: BarChart3, tab: true, show: s && can("store.report.read", scope) && features.on("sales_reports") },
        { href: `${base}/payouts`, label: "Payouts", icon: Wallet, show: s && can("store.kyc.submit", scope) },
      ],
    },
    {
      label: "Setup",
      items: [
        { href: `${base}/printers`, label: "Printers", icon: Printer, show: s && can("store.printer.manage", scope) },
        { href: `${base}/printing`, label: "Bill & KOT design", icon: ReceiptText, show: s && can("store.printer.manage", scope) },
        { href: `${base}/settings`, label: "Settings", icon: Settings, show: s && can("store.product.read", scope) },
        { href: `${base}/staff`, label: "Staff", icon: UsersRound, show: s && can("store.staff.manage", scope) },
      ],
    },
  ]
    .map((g) => ({ label: g.label, items: g.items.flatMap(({ show, ...i }) => (show ? [i] : [])) }))
    .filter((g) => g.items.length > 0);

  useShellSection({
    title: store?.name ?? "Store",
    subtitle: mall.data?.name,
    groups,
    external:
      store && mall.data ? { href: `/m/${mall.data.slug}/s/${store.slug}`, label: "Open customer page" } : undefined,
    siblings: siblings.data?.map((x) => ({ href: `/store/${x.id}`, label: x.name, hint: x.status === "active" ? undefined : "Suspended" })),
    siblingsLabel: mall.data ? `Stores in ${mall.data.name}` : "Stores",
  });
  return null;
}
