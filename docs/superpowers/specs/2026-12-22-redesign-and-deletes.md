# Layout redesign and password-protected deletes (2026-12-22)

Owner request: improve everything built so far, above all the layout, look and feel; deleting what was
created "must be through an admin pass"; make it work well, without errors.

## Deletes

How the request was read: "the created package" is anything created in MallT. Suspending was the only
way to remove an organization, mall or store before; now they can also be deleted.

| What | Who | Refused when |
|---|---|---|
| Organization, mall, store | Platform admin only | an order is open (`orders_in_progress`) or a payment, transfer or refund is still moving (`money_in_progress`) |
| Category, dish, offer, combo | Whoever could delete it before | as before |

- Every delete asks for the signed-in person's own password. `POST /api/v1/auth/staff/confirm` checks it
  and returns a token that works once, for 2 minutes, for that person; the delete sends it as
  `X-Confirm-Token`. Ten wrong tries lock it for 15 minutes. Without a valid token the answer is 403.
- Organizations, malls and stores are marked `deleted_at` (migration 0015), not erased: past orders,
  the money ledger and the audit log keep pointing at them. They vanish from every list and page, and
  their addresses answer 404. There is no undo in the app.

## Layout

- **Approach chosen:** keep the Tabble brand board's colours and type (approved), change the structure
  of the pages. Restyling alone had been done four times without the pages feeling new. A new visual
  brand was rejected because the owner judges screens against the board.
- Customer and staff layouts are described in AGENTS.md §8. The mall page stays a list of restaurants
  (owner rule), not dishes; restaurants stay on the first screen of a phone.
- Dashboards open on "7 days" before 11 AM in India, when "Today" would be all zeros.

## Not changed

Ordering, payment, pickup-code and printing behaviour; roles and permissions; the Next.js version.
