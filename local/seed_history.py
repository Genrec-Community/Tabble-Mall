"""Two weeks of sample orders for the local demo, so reports, payouts and reviews have something
to show (local demo only; made-up customers).

Every order is a real one: a made-up customer signs in, fills a cart and checks out through the
API, and the store accepts, cooks and hands it over with the pickup code. Only afterwards are the
orders' times moved into the past, straight in the local database, which is the one thing the API
cannot do. Nothing here runs against a hosted site.

The sample orders repeat every 14 days: `arrange()` runs on every start and keeps each order at
the latest moment, not in the future, that matches its weekday and time of day. So the last two
weeks, today included, always look lived in, however long ago the demo was installed. Orders made
by real sign-ins are never moved.
"""

import asyncio
import json
import os
import random
import re
import urllib.error
import urllib.request
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import seed_demo
from seed_demo import ApiFailed

LOCAL = Path(__file__).resolve().parent
API_LOG = LOCAL / "logs" / "api.log"
DB_URL = os.environ.get("DATABASE_URL", "postgresql+asyncpg://mallt@127.0.0.1:55433/mallt")
IST = ZoneInfo("Asia/Kolkata")
CYCLE = timedelta(days=14)
MARGIN = timedelta(minutes=20)  # the newest sample order is at least this old
BUMP = 1_000_000  # parks order numbers out of the way while a day is renumbered

# Made-up customers. Their phone numbers (90000 100xx) are how the sample orders are recognised.
PHONE_PREFIX = "90000100"
CUSTOMERS = [
    "Priya", "Arjun", "Divya", "Karthik", "Meena", "Rahul", "Sneha", "Vikram", "Anjali", "Suresh",
    "Lakshmi", "Naveen", "Pooja", "Rohit", "Kavya", "Ganesh", "Swathi", "Imran", "Deepa", "Manoj",
    "Fathima", "Ashwin", "Nithya", "Joseph", "Revathi", "Sanjay", "Harini", "Prakash", "Aishwarya",
    "Dinesh",
]  # fmt: skip

# How busy each restaurant is, relative to the others.
POPULARITY = {
    "biryani-darbar": 20,
    "madras-tiffin": 17,
    "burger-hub": 15,
    "chai-point": 14,
    "slice-society": 11,
    "wok-express": 10,
    "scoops-shakes": 9,
    "tandoor-junction": 8,
    "green-bowl": 5,
}
ORDERS_PER_WEEKDAY = [15, 14, 15, 16, 22, 30, 28]  # Monday .. Sunday
# (start hour, end hour, weight): a lunch rush, a tea-time bump and dinner.
HOURS = [(10.5, 12.0, 8), (12.0, 14.5, 38), (14.5, 16.0, 8), (16.0, 18.5, 16), (18.5, 21.5, 30)]

GOOD = [
    "Hot and fresh, ready before I reached the counter.",
    "Ordered from two places and collected both in one go. So easy.",
    "Tasty and well packed.",
    "No queue at all. Will order again.",
    "Loved it. The portion was generous.",
    "Quick pickup, food was great.",
    "Exactly what I wanted after shopping.",
]
FINE = [
    "Good food. Took a few minutes longer than it said.",
    "Nice, though a little spicy for me.",
    "Decent. The portion could be bigger.",
]
POOR = ["It had gone a bit cold by the time I collected it.", "Missed the extra I had asked for."]
REPLIES = ["Thank you! See you again soon.", "Glad you enjoyed it.", "Thanks for the feedback."]
REJECT_REASONS = ["Sold out of an item", "Kitchen is too busy right now"]


def call(
    method: str,
    path: str,
    token: str | None = None,
    body: Any = None,
    headers: dict[str, str] | None = None,
) -> Any:
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(f"{seed_demo.API}{path}", data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    for key, value in (headers or {}).items():
        req.add_header(key, value)
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            raw = res.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as exc:
        raise ApiFailed(exc.code, f"{method} {path}: {exc.read().decode()}") from exc


def phone(index: int) -> str:
    return f"{PHONE_PREFIX}{index:02d}"


def customer_login(index: int) -> str:
    """Signs a made-up customer in. Locally the code goes to the API log, not out by SMS."""
    start = API_LOG.stat().st_size if API_LOG.exists() else 0
    call("POST", "/auth/customer/otp/request", body={"phone": phone(index)})
    with open(API_LOG, encoding="utf-8", errors="replace") as log:
        log.seek(start)
        codes = re.findall(r"DEV OTP for \S+ is (\d{6})", log.read())
    if not codes:
        raise ApiFailed(0, "no sign-in code in local/logs/api.log")
    token = str(
        call("POST", "/auth/customer/otp/verify", body={"phone": phone(index), "otp": codes[-1]})[
            "access_token"
        ]
    )
    call("PATCH", "/auth/customer/me", token, {"name": CUSTOMERS[index]})
    return token


# ---- when the sample orders happened -------------------------------------------------------------


def plan_times(rng: random.Random, now: datetime) -> list[datetime]:
    """Order times for the 14 days up to yesterday, busier at weekends and at meal times."""
    today = now.astimezone(IST).replace(hour=0, minute=0, second=0, microsecond=0)
    times = []
    for back in range(1, CYCLE.days + 1):
        day = today - timedelta(days=back)
        count = ORDERS_PER_WEEKDAY[day.weekday()] + rng.randint(-2, 3)
        for _ in range(count):
            lo, hi, _w = rng.choices(HOURS, weights=[h[2] for h in HOURS])[0]
            times.append(day + timedelta(hours=rng.uniform(lo, hi)))
    return sorted(times)


def cycle_shift(at: datetime, now: datetime) -> timedelta:
    """How far to move an order so it sits at its latest matching moment that is not too new."""
    return ((now - MARGIN - at) // CYCLE) * CYCLE


# ---- placing the orders --------------------------------------------------------------------------


class Seeder:
    def __init__(self, owner: str, mall_id: str) -> None:
        self.owner = owner
        self.rng = random.Random(2026)
        self.tokens: dict[int, str] = {}
        stores = call("GET", f"/malls/{mall_id}/stores", owner)
        self.stores = {s["slug"]: s for s in stores if s["slug"] in POPULARITY}
        self.menus = {
            slug: [
                p
                for p in call("GET", f"/stores/{s['id']}/products", owner)
                if p["is_available"] and p["stock_mode"] == "manual"
            ]
            for slug, s in self.stores.items()
        }

    def token(self, index: int) -> str:
        if index not in self.tokens:
            self.tokens[index] = customer_login(index)
        return self.tokens[index]

    def as_customer(self, index: int, method: str, path: str, **kw: Any) -> Any:
        try:
            return call(method, path, self.token(index), **kw)
        except ApiFailed as exc:
            if exc.status != 401:
                raise
            del self.tokens[index]  # the 15-minute token ran out
            return call(method, path, self.token(index), **kw)

    def as_owner(self, method: str, path: str, body: Any = None) -> Any:
        try:
            return call(method, path, self.owner, body)
        except ApiFailed as exc:
            if exc.status != 401:
                raise
            self.owner = seed_demo.login(seed_demo.ORG_OWNER, seed_demo.PASSWORD)
            return call(method, path, self.owner, body)

    def fill_cart(self, who: int) -> None:
        rng = self.rng
        slugs = list(self.stores)
        weights = [POPULARITY[s] for s in slugs]
        picked = {rng.choices(slugs, weights=weights)[0]}
        if rng.random() < 0.38:  # the point of MallT: one cart, several restaurants
            picked.add(rng.choices(slugs, weights=weights)[0])
        if rng.random() < 0.08:
            picked.add(rng.choices(slugs, weights=weights)[0])
        for slug in picked:
            menu = self.menus[slug]
            # Earlier dishes on a menu are its best sellers.
            dish_weights = [1 / (1 + i * 0.35) for i in range(len(menu))]
            dishes = {rng.choices(range(len(menu)), weights=dish_weights)[0] for _ in range(2)}
            for i in dishes:
                dish = menu[i]
                variant = rng.choices(
                    dish["variants"], weights=[3] + [1] * (len(dish["variants"]) - 1)
                )[0]
                options = [
                    o["id"]
                    for g in dish["option_groups"]
                    for o in g["options"][: g["max_select"]]
                    if rng.random() < 0.2
                ]
                self.as_customer(
                    who,
                    "POST",
                    f"/malls/{seed_demo.MALL_SLUG}/cart/lines",
                    body={
                        "product_id": dish["id"],
                        "variant_id": variant["id"],
                        "option_ids": options,
                        "quantity": rng.choices([1, 2, 3], weights=[70, 24, 6])[0],
                    },
                )

    def one_order(self, who: int, at: datetime, times: dict[str, datetime]) -> None:
        """Places one order and takes it to its end, noting when it is meant to have happened."""
        rng = self.rng
        self.as_customer(who, "DELETE", f"/malls/{seed_demo.MALL_SLUG}/cart")
        self.fill_cart(who)
        order = self.as_customer(
            who,
            "POST",
            f"/malls/{seed_demo.MALL_SLUG}/checkout",
            body={},
            headers={"Idempotency-Key": str(uuid.uuid4())},
        )
        times[str(order["id"])] = at
        if order["status"] != "paid":
            return
        for part in order["stores"]:
            sid = self.stores[part["store_slug"]]["id"]
            base = f"/stores/{sid}/orders/{part['id']}"
            roll = rng.random()
            if roll < 0.025:
                self.as_owner("POST", f"{base}/reject", {"reason": rng.choice(REJECT_REASONS)})
                continue
            if roll < 0.04:
                self.as_customer(who, "POST", f"/orders/stores/{part['id']}/cancel")
                continue
            for step in ("accept", "preparing", "ready"):
                self.as_owner("POST", f"{base}/{step}")
            self.hand_over(base, part["pickup_code"])
            if rng.random() < 0.45:
                rating = rng.choices([5, 4, 3, 2], weights=[52, 34, 10, 4])[0]
                pool = GOOD if rating >= 4 else FINE if rating == 3 else POOR
                comment = rng.choice(pool) if rng.random() < 0.7 else None
                self.as_customer(
                    who,
                    "PUT",
                    f"/orders/stores/{part['id']}/review",
                    body={"rating": rating, "comment": comment},
                )

    def hand_over(self, base: str, code: str) -> None:
        """A counter may take only so many pickup codes in ten minutes, which two weeks of orders
        placed in two minutes run into. The count is cleared (local database) and tried again."""
        try:
            self.as_owner("POST", f"{base}/pickup", {"code": code})
        except ApiFailed as exc:
            if exc.status != 429:
                raise
            asyncio.run(_clear_pickup_counts())
            self.as_owner("POST", f"{base}/pickup", {"code": code})

    def reply_to_reviews(self) -> None:
        for store in self.stores.values():
            page = self.as_owner("GET", f"/stores/{store['id']}/reviews")
            reviews = page["items"] if isinstance(page, dict) else page
            for review in reviews:
                if review.get("comment") and not review.get("reply") and self.rng.random() < 0.4:
                    self.as_owner(
                        "PUT",
                        f"/stores/{store['id']}/reviews/{review['id']}/reply",
                        {"reply": self.rng.choice(REPLIES)},
                    )


# ---- moving orders in time (local database only) -------------------------------------------------

# Every time on an order moves together, so its story (paid, accepted, ready, collected,
# reviewed) stays in step. $1 = customer order ids, $2 = how far each one moves.
MOVES = "WITH d AS (SELECT * FROM unnest($1::uuid[], $2::interval[]) AS t(id, delta)) "
SHIFT_SQL = [
    """UPDATE reviews r SET created_at = r.created_at + d.delta, updated_at = r.updated_at + d.delta
       FROM d, store_orders s WHERE s.customer_order_id = d.id AND r.store_order_id = s.id""",
    """UPDATE order_events e SET created_at = e.created_at + d.delta
       FROM d, store_orders s WHERE s.customer_order_id = d.id AND e.store_order_id = s.id""",
    """UPDATE print_jobs j SET created_at = j.created_at + d.delta,
           updated_at = j.updated_at + d.delta, sent_at = j.sent_at + d.delta,
           acked_at = j.acked_at + d.delta
       FROM d, store_orders s WHERE s.customer_order_id = d.id AND j.store_order_id = s.id""",
    """UPDATE payments p SET created_at = p.created_at + d.delta,
           updated_at = p.updated_at + d.delta FROM d WHERE p.customer_order_id = d.id""",
    """UPDATE payment_tasks p SET created_at = p.created_at + d.delta,
           updated_at = p.updated_at + d.delta, next_attempt_at = p.next_attempt_at + d.delta
       FROM d WHERE p.customer_order_id = d.id""",
    """UPDATE ledger_entries l SET created_at = l.created_at + d.delta
       FROM d WHERE l.customer_order_id = d.id""",
    f"""UPDATE store_orders s SET created_at = s.created_at + d.delta,
           updated_at = s.updated_at + d.delta, accept_by = s.accept_by + d.delta,
           accepted_at = s.accepted_at + d.delta, ready_at = s.ready_at + d.delta,
           picked_up_at = s.picked_up_at + d.delta, pickup_at = s.pickup_at + d.delta,
           order_date = ((s.created_at + d.delta) AT TIME ZONE 'Asia/Kolkata')::date,
           order_no = s.order_no + {BUMP}
       FROM d WHERE s.customer_order_id = d.id""",
    """UPDATE customer_orders c SET created_at = c.created_at + d.delta,
           updated_at = c.updated_at + d.delta, pay_by = c.pay_by + d.delta,
           pickup_at = c.pickup_at + d.delta FROM d WHERE c.id = d.id""",
]
# Days that received orders get their slip numbers again, 1, 2, 3... in time order.
TOUCHED = f"(SELECT DISTINCT store_id, order_date FROM store_orders WHERE order_no >= {BUMP})"
RENUMBER_SQL = [
    f"""UPDATE store_orders s SET order_no = s.order_no + {2 * BUMP}
        FROM {TOUCHED} t
        WHERE s.store_id = t.store_id AND s.order_date = t.order_date AND s.order_no < {BUMP}""",
    f"""UPDATE store_orders s SET order_no = r.n
        FROM (SELECT id, row_number() OVER (
                  PARTITION BY store_id, order_date ORDER BY created_at, id) AS n
              FROM store_orders WHERE order_no >= {BUMP}) r
        WHERE s.id = r.id""",
    """INSERT INTO order_counters (store_id, day, last_no)
       SELECT store_id, order_date, max(order_no) FROM store_orders GROUP BY 1, 2
       ON CONFLICT (store_id, day) DO UPDATE SET last_no = EXCLUDED.last_no""",
    """UPDATE order_counters c SET last_no = 0 WHERE NOT EXISTS (
           SELECT 1 FROM store_orders s WHERE s.store_id = c.store_id AND s.order_date = c.day)""",
    # The payouts screens show a label written when the order was paid.
    """UPDATE payment_tasks p SET order_label = '#' || s.order_no || ' · ' || s.order_date
       FROM store_orders s WHERE p.store_order_id = s.id
       AND p.order_label IS DISTINCT FROM '#' || s.order_no || ' · ' || s.order_date""",
]


async def _connect() -> Any:
    import asyncpg  # the API's own driver

    return await asyncpg.connect(DB_URL.replace("postgresql+asyncpg://", "postgresql://"))


async def _clear_pickup_counts() -> None:
    conn = await _connect()
    try:
        await conn.execute("DELETE FROM kv_store WHERE key LIKE '%rl:pickup:store:%'")
    finally:
        await conn.close()


async def _move(conn: Any, moves: dict[str, timedelta]) -> None:
    moves = {k: v for k, v in moves.items() if v}
    if not moves:
        return
    async with conn.transaction():
        for sql in SHIFT_SQL:
            await conn.execute(MOVES + sql, list(moves), list(moves.values()))
        for sql in RENUMBER_SQL:
            await conn.execute(sql)


SAMPLE_ORDERS = f"""SELECT c.id::text, c.created_at FROM customer_orders c
    JOIN customers u ON u.id = c.customer_id
    WHERE u.phone LIKE '%{PHONE_PREFIX}__'"""


async def _arrange(now: datetime) -> int:
    conn = await _connect()
    try:
        rows = await conn.fetch(SAMPLE_ORDERS)
        moves = {r["id"]: cycle_shift(r["created_at"], now) for r in rows}
        await _move(conn, moves)
        return sum(1 for delta in moves.values() if delta)
    finally:
        await conn.close()


async def _backdate(times: dict[str, datetime], now: datetime) -> None:
    conn = await _connect()
    try:
        rows = await conn.fetch(
            "SELECT id::text, created_at FROM customer_orders WHERE id = ANY($1::uuid[])",
            list(times),
        )
        moves = {}
        for r in rows:
            target = times[r["id"]]
            moves[r["id"]] = target + cycle_shift(target, now) - r["created_at"]
        await _move(conn, moves)
    finally:
        await conn.close()


async def _count() -> int:
    conn = await _connect()
    try:
        return int(await conn.fetchval(f"SELECT count(*) FROM ({SAMPLE_ORDERS}) s"))
    finally:
        await conn.close()


def arrange() -> None:
    """Keeps the sample orders inside the last two weeks. Safe to run on every start."""
    try:
        asyncio.run(_arrange(datetime.now(UTC)))
    except Exception as exc:  # noqa: BLE001 (the demo still works with older dates)
        print(f"  could not bring the sample orders up to date: {exc}")


def ensure(owner: str, mall_id: str) -> None:
    """Adds the sample orders once; afterwards only keeps their dates fresh."""
    try:
        have = asyncio.run(_count())
    except Exception as exc:  # noqa: BLE001
        print(f"  skipped the sample orders: {exc}")
        return
    if have:
        arrange()
        return
    now = datetime.now(UTC)
    seeder = Seeder(owner, mall_id)
    plan = plan_times(seeder.rng, now)
    print(f"  placing {len(plan)} sample orders for the last two weeks (a minute or two)...")
    times: dict[str, datetime] = {}
    try:
        for at in plan:
            who = seeder.rng.randrange(len(CUSTOMERS))
            try:
                seeder.one_order(who, at, times)
            except ApiFailed as exc:
                if exc.status in (0, 401, 403, 429):
                    raise  # otherwise carry on: one odd cart must not stop the rest
        seeder.reply_to_reviews()
    except (ApiFailed, OSError) as exc:
        print(f"  stopped placing sample orders early: {exc}")
    finally:
        # Whatever was placed must leave today's board, or it would look like live orders.
        try:
            asyncio.run(_backdate(times, now))
        except Exception as exc:  # noqa: BLE001
            print(f"  could not date the sample orders: {exc}")
    print(f"  {len(times)} sample orders are in place")
