# Warm Ivory & Paprika: one design language for MallT

Date: 2026-11-29 · Owner request: "change the entire theme and design layout, but ensure it's the best you can find"
Research: [`docs/research/2026-11-29-food-ordering-ui-design-direction.md`](../../research/2026-11-29-food-ordering-ui-design-direction.md)

## Intent

The owner was not happy with the earlier Tabble-derived looks: black, orange and gold for
customers, and Tabble red for staff. He asked for the best design available, grounded in
psychology, ease, comfort and a premium feel. The research recommended one direction, and this
spec records it.

## Goals

- **Customers:** order quickly with one hand on a mid-range Android phone in a bright mall, trust
  the single payment, and find the pickup moment obvious.
- **Premium feel:** it should come from restraint, meaning one accent, generous space and a
  classy serif for headlines, rather than from gold, glass or animation.
- **Staff:** read the live board from across a counter, never miss a waiting order, and work on
  calm, consistent dashboards elsewhere.

## Non-goals and anti-goals

- No new dependencies, frameworks or paid fonts. All fonts come from Google Fonts through
  `next/font`.
- No change to behaviour, data flow, labels used by e2e, or the API.
- No customer dark mode in this pass. The research rates it optional, and it is noted as a follow-up.
- **Anti-goals:**
  - a "luxury" look that feels expensive or slow to mass-market users
  - colour used as the only signal for anything

## Approaches considered

1. **Warm Ivory & Paprika (chosen).** This is a light, warm canvas with one paprika accent,
   using Plus Jakarta Sans and Fraunces. It is supported by:
   - legibility research, which found light screens better, especially for small text such as prices
   - all of the leading Indian and global food apps using light canvases
   - a paprika that passes contrast both with white text on it and as text on the canvas
2. **Cream with forest green and Manrope (runner-up).** This is close to Sweetgreen. It was
   rejected because the green competes with the veg mark and reads as "health food".
3. **Keep the black "lux" canvas and refine it.** This was rejected because:
   - small text is less legible on dark
   - it glares under mall lighting
   - no evidence shows an appetite advantage
   - the owner said the look was not as expected

## Design

- **Tokens:** all colours are defined in `frontend/src/app/globals.css`.
  - The customer `.lux` scope uses canvas #FBF8F3, cards #FFFFFF, ink #1C1917, secondary text
    #57534E, border #ECE5DB and accent #B83A0E (pressed state #9A3412).
  - Veg is #14803A and non-veg #7A3B12, both drawn as the FSSAI shapes.
  - The tag colour is #8A6A1F.
  - Staff screens share the warm neutrals: canvas #F7F4EF and the same accent.
  - Dark mode uses canvas #14110F, surface #1E1A17 and accent #FF7A3D with dark text on it.
- **Type:**
  - Plus Jakarta Sans (with latin-ext, so the ₹ sign renders in the app font) for all interface text.
  - Fraunces 500/600 via `font-display` for headlines of 22 px and up.
  - JetBrains Mono for order numbers and money in dashboard tables.
- **Customer layout:**
  - Menus are dish rows. The left side holds the mark, a "Bestseller" tag (honest: top sellers
    only), the name, the price and two lines of description. A 120 px photo sits on the right
    with an ADD pill that turns into a paprika "− n +" stepper.
  - Horizontal strips keep the tile card.
  - The cart bar reads "n items · m restaurants / ₹total · no extra charges".
  - The pickup code is a large tabular number. Its card turns solid green when food is ready.
  - Customer prices drop ".00".
- **Staff layout:**
  - The sidebar shell and the dash kit are unchanged in structure.
  - Page titles use Fraunces.
  - The live board is dark by default (a "Kitchen mode" / "Light board" toggle, remembered per
    device).
  - Tickets show a 32 px order number. The age badge turns amber at 8 minutes and red with an
    icon at 15. Action buttons are 56 px tall, and "Customer collecting…" is green.
  - Status colours are blue for new, amber for preparing, green for ready and red for late.
- **Motion:** 120–320 ms, a small pop when the stepper changes, `prefers-reduced-motion`
  respected, and no backdrop blur on scrolling bars.

## Left to the builder / follow-ups

- Customer dark mode that follows the phone's setting.
- A command palette and same-day-last-week comparisons on the dashboards.
- A repeating new-order chime with a full-screen flash, and a "+10 min prep" control on the board.
- A light vs dark board test in a real food court.
