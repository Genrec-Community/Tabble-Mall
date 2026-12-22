# Delivery by Swiggy (2026-12-15)

Owner request: use Swiggy's builder tools (https://mcp.swiggy.com/builders/) in MallT, for Swiggy
Food. This reopens delivery only in this form: Swiggy delivers, MallT relays.

## What Swiggy offers

- Four MCP servers (`/food`, `/im`, `/dineout`, `/scenes`) on `mcp.swiggy.com`, Streamable HTTP in
  stateless JSON mode. We use `/food` only.
- Everything acts for a signed-in Swiggy customer: OAuth 2.1 with PKCE and Dynamic Client
  Registration; the customer verifies with phone and OTP on Swiggy's page. There is nothing for
  restaurants, so a Swiggy order can never arrive in MallT.
- Free to build on `http://localhost`. Staging (`mcp-staging.swiggy.com`, seeded data) and
  production need Swiggy's approval at https://mcp.swiggy.com/builders/access/ and an allowlisted
  HTTPS redirect address. Production follows 48 hours of working staging.
- Their rules: confirm items and total with the customer before ordering; never blind-retry
  `place_food_order`; no scraping, bulk export, price comparison or hiding Swiggy's brand; show the
  square logo with "Powered by Swiggy" from discovery to tracking; no "official" or "certified".
- Limits on this path: one restaurant per cart, cash on delivery, carts up to Rs 1,000.

## What MallT does

- Owner switch `swiggy_delivery` ("Delivery by Swiggy"), **off by default**. While off, every
  `/api/v1/swiggy` endpoint answers 404 `feature_off` and no page links to it.
- Mall page: a card "Not at the mall? Get it delivered" opens `/m/<mall>/delivery`.
- Flow: sign in to MallT, connect Swiggy, choose a saved Swiggy address, choose one of the mall's
  restaurants (searched on Swiggy by its name), add dishes, review Swiggy's own cart and total,
  confirm in a dialog, then live status with a link to Swiggy's tracking page.
- Dishes with sizes or add-ons are shown but not addable in v1 (the customer is pointed to the
  Swiggy app); UPI and coupons are also left for later.
- Nothing about a Swiggy order is stored. The customer's Swiggy token is kept in `KV`, encrypted
  (Fernet, key from `SWIGGY_TOKEN_KEY` or `JWT_SECRET`), for at most 30 days or until they
  disconnect. Menus and prices are fetched per request.
- No new dependency: the client is `httpx` JSON-RPC (`modules/swiggy/client.py`).

## API (`/api/v1/swiggy`, customer session required)

`GET status`, `POST connect`, `POST callback`, `POST disconnect`, `GET addresses`,
`GET restaurants`, `GET restaurants/{id}/menu`, `GET cart`, `PUT cart`, `POST orders`,
`GET orders/{id}`. Money is integer paise; Swiggy's rupee figures are converted at the edge.

`POST orders` re-reads Swiggy's cart and refuses unless the total equals the one the customer
confirmed, it is within Rs 1,000, every line is in stock and cash is offered. If Swiggy's reply is
lost it answers 502 `swiggy_order_unknown` and tells the customer to check the Swiggy app; it never
places the order a second time.

## Going live

1. Try it on a computer: switch the feature on in Owner controls; `http://localhost:8080` needs no
   approval. Orders placed this way are real Swiggy orders.
2. Apply to Swiggy with the redirect address `<site>/delivery/swiggy/callback`, the `food` server
   and a short screen recording.
3. Point `SWIGGY_MCP_URL` at staging, run for 48 hours, then production.

Not verified against the real service: tool calls after sign-in (they need a Swiggy account's
OTP). Registration, the sign-in redirect and the discovery documents were checked against
`mcp.swiggy.com` on 2026-12-15; the rest is tested against a stand-in built from Swiggy's reference.
