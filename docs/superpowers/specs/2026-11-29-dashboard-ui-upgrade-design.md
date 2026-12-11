# Dashboard UI upgrade (Tabble look for staff screens)

Date: 2026-11-29 · Asked by: Samyukth ("the UI is not as expected, upgrade it")

## Intent

The customer pages already follow Tabble's diner "lux" look. The staff side (store, org and
owner/platform dashboards, staff login) is still the stock "functionality first" shadcn screen:
a row of text tabs, black buttons, empty white space. The owner's reference for every screen is
Genrec-Community/tabble, whose admin panel is a light canvas with white cards, one brand red for
the main action, a left sidebar with icons, status colours by urgency, and mono numbers for money.
This replaces AGENTS.md's "no custom visual design yet" phase: the owner has now supplied the
inspiration (Tabble).

## Goals

- Staff dashboards look and navigate like Tabble's admin: sidebar shell, page headers, cards,
  KPI tiles, status-coloured order tickets, food marks, light/dark toggle.
- Store overview becomes a real "today" dashboard (live order counts, today's sales, quick links).
- Sales reports get a proper chart for orders by hour.
- Customer pages keep the lux look; only small fixes found while checking.

## Non-goals / anti-goals

- No behaviour, API or permission changes. Every page keeps its data logic; only presentation.
- No new dependencies (lucide icons, Tailwind and shadcn are already there; charts are plain SVG/CSS).
- Nothing that slows the customer pages (150 KB JS budget).
- Do not break e2e selectors: link and button names stay the same.

## Approaches considered

1. **Theme tokens + new shell + targeted page polish (chosen).** Re-point shadcn's CSS variables at
   Tabble's staff palette so every existing component restyles at once, swap the top tab row for a
   Tabble-style sidebar, then hand-polish the screens people use most (orders board, store overview,
   menu, reports, owner controls, login). Biggest visible change for the least risk.
2. Port Tabble's admin components wholesale. Rejected: Tabble's components are wired to its own API
   and token names; porting means rewriting MallT's data layer.
3. Only change colours. Rejected: the layout (tab row, empty overview page) is most of what feels
   unfinished.

## Design

- Tokens (globals.css): canvas #F4F5F7, card #FFF, primary #E51924 (Tabble red), border #E5E7EB,
  muted text #5B6169, status pending/preparing/ready colours from Tabble tokens.css, Inter for text,
  JetBrains Mono for money and codes. `.dark` block mirrors Tabble's kitchen dark theme.
- Shell: 240px sidebar (logo tile, area name, grouped section links with icons, account footer with
  change password, theme toggle, sign out); mobile top bar with a drawer. Scoped layouts (store, org)
  register their section links with the shell instead of drawing tabs.
- Shared `PageHeader` (title, description, actions) and `StatTile`.
- Orders board: columns with a coloured edge bar and count, ticket cards with mono order numbers,
  elapsed time and one big action button.
- Menu: food-mark squares (veg/non-veg/egg), mono prices, actions grouped at the right.
- Reports: KPI tiles and an hourly bar chart.

## Left to the builder

Exact spacing and which secondary pages get more than the theme (staff, printers, payouts, audit).
