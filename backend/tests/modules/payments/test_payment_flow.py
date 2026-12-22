"""The whole money flow, checked against the owner's rules (2026-11-23/24): MallT keeps and pays
nothing, each store bears 0.50% on its own share and is paid at once, a refund returns only what
the store received, and no payment, refund or transfer ever happens twice."""

import hashlib
import hmac
import json
import time

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from mallt.modules.orders.pricing import gateway_fee, store_payout
from mallt.modules.orders.service import OrderService
from mallt.modules.payments.enums import TaskKind, TaskStatus
from mallt.modules.payments.models import LedgerEntry, PaymentTask
from mallt.modules.payments.provider import FakePaymentProvider
from mallt.modules.payments.runner import run_money_tasks
from mallt.modules.payments.zoho import verify_signature
from tests.modules.catalog.conftest import World, product_body
from tests.modules.orders.conftest import CART, Menu, line
from tests.modules.payments.test_payments_api import (
    CHECKOUT,
    WEBHOOK,
    _fake_start,
    _paid_order,
    _root,
    gateway,  # noqa: F401
    onboard,
    session_of,
    signed,
    start_checkout,
    zoho_app,  # noqa: F401
)


async def ledger(db: AsyncSession) -> dict[str, int]:
    rows = await db.execute(
        select(LedgerEntry.kind, func.sum(LedgerEntry.amount_paise)).group_by(LedgerEntry.kind)
    )
    return {str(k): int(v) for k, v in rows.all()}


async def tasks(db: AsyncSession) -> list[PaymentTask]:
    stmt = select(PaymentTask).order_by(PaymentTask.id).execution_options(populate_existing=True)
    return list((await db.execute(stmt)).scalars())


def store(order: dict, slug: str) -> dict:
    return next(s for s in order["stores"] if s["store_slug"] == slug)


# ---------- fee and rounding ----------


@pytest.mark.parametrize(
    ("total", "fee"),
    [(0, 0), (1, 0), (99, 0), (100, 1), (199, 1), (299, 1), (300, 2), (9999, 50), (12000, 60)],
)
def test_fee_is_half_a_percent_rounded_half_up(total: int, fee: int) -> None:
    assert gateway_fee(total, 50) == fee
    assert store_payout(total, fee) == total - fee


def test_fee_never_drifts_from_half_a_percent_by_a_paisa() -> None:
    for total in range(0, 250_000, 7):
        fee = gateway_fee(total, 50)
        assert isinstance(fee, int) and abs(fee * 10_000 - total * 50) <= 5_000


async def test_odd_prices_split_exactly_with_nothing_left_for_mallt(
    client: httpx.AsyncClient,
    alice: dict,
    world: World,
    gateway: FakePaymentProvider,  # noqa: F811
    db_session: AsyncSession,
) -> None:
    await onboard(client, world)
    made = []
    for shop, owner, price in (
        (world.store, world.owner, 9999),
        (world.other_store, world.other_store_owner, 3333),
    ):
        r = await client.post(
            f"/api/v1/stores/{shop.id}/products",
            json=product_body(
                name=f"Odd {price}",
                variants=[{"name": "One", "price_paise": price}],
                option_groups=[],
            ),
            headers=owner,
        )
        assert r.status_code == 201, r.text
        made.append(r.json())
    await client.post(f"{CART}/lines", json=line(made[0], qty=3), headers=alice)
    await client.post(f"{CART}/lines", json=line(made[1]), headers=alice)
    r = await client.post(CHECKOUT, json={}, headers={**alice, "Idempotency-Key": "odd"})
    assert r.status_code == 201, r.text
    order = r.json()
    assert order["total_paise"] == 3 * 9999 + 3333 == sum(s["total_paise"] for s in order["stores"])
    paid = gateway.pay(session_of(gateway))
    await client.post(
        f"/api/v1/orders/{order['id']}/payment",
        json={"payment_id": paid.payment_ref},
        headers=alice,
    )
    assert gateway.charges == [(33330, order["id"])]
    # 29997 * 0.5% = 149.985 -> 150; 3333 * 0.5% = 16.665 -> 17
    assert sorted(t[0] for t in gateway.transfers) == [3333 - 17, 29997 - 150]
    totals = await ledger(db_session)
    # everything the customer paid is either a store's payout or that store's own gateway fee
    assert totals["charge"] == totals["transfer"] + totals["gateway_fee"] == 33330
    assert set(totals) == {"charge", "gateway_fee", "transfer"}


# ---------- every way an order can be given back ----------


async def test_expiry_takes_both_shares_back_and_refunds_them(
    client: httpx.AsyncClient,
    app: FastAPI,
    alice: dict,
    menu: Menu,
    world: World,
    gateway: FakePaymentProvider,  # noqa: F811
    db_session: AsyncSession,
) -> None:
    await onboard(client, world)
    order = await _paid_order(client, alice, menu, gateway)
    await db_session.execute(text("UPDATE store_orders SET accept_by = now() - interval '1 min'"))
    svc = OrderService(db_session, app.state.kv, app.state.bus, gateway)
    assert await svc.sweep_expired() == 2
    await db_session.flush()
    await run_money_tasks(app)
    got = (await client.get(f"/api/v1/orders/{order['id']}", headers=alice)).json()
    assert {s["status"] for s in got["stores"]} == {"refunded"}
    assert sorted(r[0] for r in gateway.reversals) == [5970, 11940]
    assert sorted(r[0] for r in gateway.refunds) == [5970, 11940]
    assert await ledger(db_session) == {
        "charge": 18000,
        "gateway_fee": 90,
        "transfer": 17910,
        "transfer_reversal": -17910,
        "refund": -17910,
    }
    assert await svc.sweep_expired() == 0  # and never a second time


async def test_customer_cancel_before_accept_refunds_that_store_only(
    client: httpx.AsyncClient,
    alice: dict,
    bob: dict,
    menu: Menu,
    world: World,
    gateway: FakePaymentProvider,  # noqa: F811
) -> None:
    await onboard(client, world)
    order = await _paid_order(client, alice, menu, gateway)
    chai = store(order, "chai-point")
    url = f"/api/v1/orders/stores/{chai['id']}/cancel"
    assert (await client.post(url, headers=bob)).status_code == 404
    r = await client.post(url, headers=alice)
    assert r.status_code == 200, r.text
    assert store(r.json(), "chai-point")["status"] == "refunded"
    assert store(r.json(), "burger-hub")["status"] == "paid"
    assert [r[0] for r in gateway.reversals] == [5970]
    assert gateway.refunds == [(5970, f"so:{chai['id']}")]
    assert (await client.post(url, headers=alice)).status_code == 409  # cannot cancel twice
    assert len(gateway.refunds) == 1


async def test_store_cancel_after_accept_reverses_and_refunds(
    client: httpx.AsyncClient,
    alice: dict,
    menu: Menu,
    world: World,
    gateway: FakePaymentProvider,  # noqa: F811
) -> None:
    await onboard(client, world)
    order = await _paid_order(client, alice, menu, gateway)
    burger = store(order, "burger-hub")
    base = f"/api/v1/stores/{world.store.id}/orders/{burger['id']}"
    assert (await client.post(f"{base}/accept", headers=world.owner)).status_code == 200
    # once accepted the customer can no longer cancel, the store still can
    mine = f"/api/v1/orders/stores/{burger['id']}/cancel"
    assert (await client.post(mine, headers=alice)).status_code == 409
    r = await client.post(f"{base}/cancel", json={"reason": "fryer broke"}, headers=world.owner)
    assert r.status_code == 200 and r.json()["status"] == "refunded"
    assert [r[0] for r in gateway.reversals] == [11940]
    assert gateway.refunds == [(11940, f"so:{burger['id']}")]
    # a refunded order cannot be rejected or cancelled again
    again = await client.post(f"{base}/cancel", json={"reason": "again"}, headers=world.owner)
    assert again.status_code == 409 and len(gateway.refunds) == 1


async def test_reject_while_the_transfer_is_still_retrying(
    client: httpx.AsyncClient,
    app: FastAPI,
    alice: dict,
    menu: Menu,
    world: World,
    gateway: FakePaymentProvider,  # noqa: F811
    db_session: AsyncSession,
) -> None:
    await onboard(client, world)
    order = await start_checkout(client, alice, menu)
    paid = gateway.pay(session_of(gateway))
    gateway.flaky_next = True  # the first store's transfer times out and waits to retry
    await client.post(
        f"/api/v1/orders/{order['id']}/payment",
        json={"payment_id": paid.payment_ref},
        headers=alice,
    )
    first = (await tasks(db_session))[0]
    assert first.status is TaskStatus.PENDING and first.attempts == 1
    share = first.amount_paise
    slug = "burger-hub" if first.store_id == world.store.id else "chai-point"
    shop, owner = (
        (world.store, world.owner)
        if slug == "burger-hub"
        else (world.other_store, world.other_store_owner)
    )
    mine = store(order, slug)
    r = await client.post(
        f"/api/v1/stores/{shop.id}/orders/{mine['id']}/reject",
        json={"reason": "closed"},
        headers=owner,
    )
    assert r.status_code == 200
    await db_session.execute(text("UPDATE payment_tasks SET next_attempt_at = now()"))
    await run_money_tasks(app)
    # whatever reached the store came back before the customer was refunded, each exactly once
    sent = [t[0] for t in gateway.transfers if t[2] == f"so:{mine['id']}"]
    assert sent == [r[0] for r in gateway.reversals]
    assert gateway.refunds == [(share, f"so:{mine['id']}")]
    assert all(t.status in (TaskStatus.DONE, TaskStatus.CANCELLED) for t in await tasks(db_session))


async def test_a_failed_transfer_is_not_paid_out_after_the_order_was_refunded(
    client: httpx.AsyncClient,
    app: FastAPI,
    alice: dict,
    menu: Menu,
    world: World,
    gateway: FakePaymentProvider,  # noqa: F811
    db_session: AsyncSession,
) -> None:
    await onboard(client, world)
    order = await start_checkout(client, alice, menu)
    paid = gateway.pay(session_of(gateway))
    gateway.fail_next = True  # Zoho refuses the first store's transfer for good
    await client.post(
        f"/api/v1/orders/{order['id']}/payment",
        json={"payment_id": paid.payment_ref},
        headers=alice,
    )
    failed = (await tasks(db_session))[0]
    assert failed.status is TaskStatus.FAILED and failed.kind is TaskKind.TRANSFER
    failed_id, share = failed.id, failed.amount_paise
    slug = "burger-hub" if failed.store_id == world.store.id else "chai-point"
    shop, owner = (
        (world.store, world.owner)
        if slug == "burger-hub"
        else (world.other_store, world.other_store_owner)
    )
    mine = store(order, slug)
    r = await client.post(
        f"/api/v1/stores/{shop.id}/orders/{mine['id']}/reject",
        json={"reason": "closed"},
        headers=owner,
    )
    assert r.status_code == 200
    await run_money_tasks(app)
    # nothing reached the store, so nothing is taken back; the customer is refunded
    assert gateway.reversals == []
    assert gateway.refunds == [(share, f"so:{mine['id']}")]

    # an admin now presses "retry" on the old failed transfer: the store must not be paid for
    # an order whose money already went back to the customer
    root = await _root(client, db_session)
    await client.post(f"/api/v1/admin/payments/tasks/{failed_id}/retry", headers=root)
    await run_money_tasks(app)
    assert [t for t in gateway.transfers if t[2] == f"so:{mine['id']}"] == []
    after = next(t for t in await tasks(db_session) if t.id == failed_id)
    assert after.status is TaskStatus.CANCELLED
    overview = (await client.get("/api/v1/admin/payments", headers=root)).json()
    assert overview["failed_tasks"] == [] and overview["retrying_tasks"] == []


async def test_a_transfer_found_after_a_refund_is_taken_back(
    client: httpx.AsyncClient,
    app: FastAPI,
    alice: dict,
    menu: Menu,
    world: World,
    gateway: FakePaymentProvider,  # noqa: F811
    db_session: AsyncSession,
) -> None:
    await onboard(client, world)
    order = await start_checkout(client, alice, menu)
    paid = gateway.pay(session_of(gateway))
    gateway.fail_next = True
    await client.post(
        f"/api/v1/orders/{order['id']}/payment",
        json={"payment_id": paid.payment_ref},
        headers=alice,
    )
    failed = (await tasks(db_session))[0]
    failed_id, share = failed.id, failed.amount_paise
    reference = f"so:{failed.store_order_id}"
    # Zoho said "failed" but the money did reach the store
    gateway._transfer_refs[(failed.payment_ref, failed.account_ref or "", reference)] = "tr_late"
    burger = failed.store_id == world.store.id
    shop, owner = (
        (world.store, world.owner) if burger else (world.other_store, world.other_store_owner)
    )
    r = await client.post(
        f"/api/v1/stores/{shop.id}/orders/{failed.store_order_id}/reject",
        json={"reason": "closed"},
        headers=owner,
    )
    assert r.status_code == 200
    await run_money_tasks(app)
    assert gateway.refunds == [(share, reference)] and gateway.reversals == []
    root = await _root(client, db_session)
    await client.post(f"/api/v1/admin/payments/tasks/{failed_id}/retry", headers=root)
    await run_money_tasks(app)
    # found at the store: recorded as paid, then taken back, and never sent a second time
    assert gateway.reversals == [(share, "tr_late")]
    assert [t for t in gateway.transfers if t[2] == reference] == []
    mine = [t for t in await tasks(db_session) if str(t.store_order_id) == reference[3:]]
    assert sorted((t.kind.value, t.status.value) for t in mine) == [
        ("refund", "done"),
        ("reversal", "done"),
        ("transfer", "done"),
    ]


# ---------- a late payment ----------


async def test_a_late_payment_is_refunded_exactly_once(
    client: httpx.AsyncClient,
    app: FastAPI,
    alice: dict,
    menu: Menu,
    world: World,
    gateway: FakePaymentProvider,  # noqa: F811
    db_session: AsyncSession,
) -> None:
    await onboard(client, world)
    order = await start_checkout(client, alice, menu)
    await db_session.execute(
        text("UPDATE customer_orders SET pay_by = now() - interval '1 minute'")
    )
    svc = OrderService(db_session, app.state.kv, app.state.bus, gateway)
    assert await svc.sweep_unpaid() == 1
    paid = gateway.pay(session_of(gateway))
    # the provider tells us twice (two webhook events), and the browser confirms as well
    await svc.on_provider_payment(paid)
    await svc.on_provider_payment(paid)
    r = await client.post(
        f"/api/v1/orders/{order['id']}/payment",
        json={"payment_id": paid.payment_ref},
        headers=alice,
    )
    assert r.status_code == 200 and r.json()["status"] == "payment_failed"
    await run_money_tasks(app)
    assert sorted(r[0] for r in gateway.refunds) == [5970, 11940]
    assert gateway.transfers == []
    totals = await ledger(db_session)
    assert totals["charge"] == 18000 and totals["refund"] == -17910
    # the stores never saw the order and its stock went back
    for view in ("", "?view=active", "?view=history"):
        url = f"/api/v1/stores/{world.store.id}/orders{view}"
        listing = await client.get(url, headers=world.owner)
        assert listing.status_code == 200 and listing.json()["items"] == [], view


# ---------- webhook ----------


def test_signature_rejects_tampering_replays_and_junk() -> None:
    body, key, now = b'{"event_id":"e"}', "whsec", 1_800_000_000.0

    def header(stamp: str, payload: bytes = body, k: str = key) -> str:
        v = hmac.new(k.encode(), stamp.encode() + b"." + payload, hashlib.sha256).hexdigest()
        return f"t={stamp},v={v}"

    good = header("1800000000")
    assert verify_signature(body, good, key, now=now)
    assert verify_signature(body, header("1800000000000"), key, now=now)  # milliseconds
    assert verify_signature(
        body, good.replace("v=", "v=").upper().replace("T=", "t=").replace("V=", "v="), key, now=now
    )  # hex case does not matter
    assert not verify_signature(body + b" ", good, key, now=now)  # body changed
    assert not verify_signature(body, good, "other", now=now)  # wrong key
    assert not verify_signature(body, good, key, now=now + 301)  # replayed later
    assert not verify_signature(body, good, key, now=now - 301)  # from the future
    assert not verify_signature(body, good, "", now=now)  # no key configured
    for junk in (None, "", "t=,v=", "v=abc", "t=abc,v=abc", "garbage", good.split(",")[0]):
        assert not verify_signature(body, junk, key, now=now)
    # a signature for one timestamp cannot be reused with another
    stolen = f"t=1800000100,v={good.split('v=')[1]}"
    assert not verify_signature(body, stolen, key, now=now)


async def _zoho_order(
    client: httpx.AsyncClient,
    app: FastAPI,
    alice: dict,
    menu: Menu,
    world: World,  # noqa: F811
    db: AsyncSession,
) -> str:
    from mallt.modules.payments.enums import PayoutStatus
    from mallt.modules.payments.models import PayoutAccount

    for shop in (world.store, world.other_store):
        db.add(
            PayoutAccount(
                organization_id=shop.organization_id,
                mall_id=shop.mall_id,
                store_id=shop.id,
                provider="zoho",
                account_ref=f"ca_{shop.slug}",
                account_name="x",
                email="x@y.in",
                pan_last4="234F",
                bank_last4="5678",
                ifsc="HDFC0001234",
                mcc="5814",
                status=PayoutStatus.ACTIVE,
            )
        )
    await db.flush()
    app.state.payments.start = _fake_start  # type: ignore[method-assign]
    await client.post(f"{CART}/lines", json=line(menu.burger), headers=alice)
    await client.post(f"{CART}/lines", json=line(menu.chai, qty=2), headers=alice)
    r = await client.post(CHECKOUT, json={}, headers={**alice, "Idempotency-Key": "w"})
    assert r.status_code == 201, r.text
    return str(r.json()["id"])


def payment_event(event_id: str, order_id: str, **over: str) -> bytes:
    payment = {
        "payment_id": "4242",
        "payments_session_id": "sess-1",
        "reference_number": order_id,
        "amount": "180.00",
        "status": "succeeded",
        **over,
    }
    return json.dumps(
        {
            "event_id": event_id,
            "event_type": "payment.succeeded",
            "event_object": {"payment": payment},
        }
    ).encode()


async def test_webhook_ignores_forged_wrong_and_repeated_payments(
    client: httpx.AsyncClient,
    zoho_app: FastAPI,  # noqa: F811
    alice: dict,
    menu: Menu,
    world: World,
    db_session: AsyncSession,
) -> None:
    oid = await _zoho_order(client, zoho_app, alice, menu, world, db_session)

    async def status() -> str:
        return (await client.get(f"/api/v1/orders/{oid}", headers=alice)).json()["status"]

    good = payment_event("evt-1", oid)
    # unsigned, signed with another key, an old timestamp, or a body changed after signing
    assert (await client.post(WEBHOOK, content=good)).status_code == 401
    assert (await client.post(WEBHOOK, content=good, headers=signed(good, "x"))).status_code == 401
    old = str(int(time.time()) - 3600)
    v = hmac.new(b"whsec", old.encode() + b"." + good, hashlib.sha256).hexdigest()
    stale = {"X-Zoho-Webhook-Signature": f"t={old},v={v}"}
    assert (await client.post(WEBHOOK, content=good, headers=stale)).status_code == 401
    bigger = payment_event("evt-1", oid, amount="1.00")
    assert (await client.post(WEBHOOK, content=bigger, headers=signed(good))).status_code == 401
    assert await status() == "placed"

    # properly signed, but not this order's money: a short payment, a failed one, another order
    for n, over in enumerate(
        ({"amount": "179.99"}, {"status": "failed"}, {"reference_number": "not-an-order"})
    ):
        body = payment_event(f"bad-{n}", oid, **over)
        assert (await client.post(WEBHOOK, content=body, headers=signed(body))).status_code == 200
    assert await status() == "placed"
    assert await ledger(db_session) == {}

    # the real one, then Zoho sends it again under a new event id
    for event_id in ("evt-1", "evt-1", "evt-2"):
        body = payment_event(event_id, oid)
        assert (await client.post(WEBHOOK, content=body, headers=signed(body))).status_code == 200
    assert await status() == "paid"
    totals = await ledger(db_session)
    assert totals == {"charge": 18000, "gateway_fee": 90}  # Zoho is down: transfers wait
    waiting = await tasks(db_session)
    assert sorted(t.amount_paise for t in waiting) == [5970, 11940]
    assert {t.kind for t in waiting} == {TaskKind.TRANSFER}


async def test_webhook_reported_failures_reopen_the_money_task(
    client: httpx.AsyncClient,
    zoho_app: FastAPI,  # noqa: F811
    alice: dict,
    menu: Menu,
    world: World,
    db_session: AsyncSession,
) -> None:
    oid = await _zoho_order(client, zoho_app, alice, menu, world, db_session)
    body = payment_event("evt-1", oid)
    await client.post(WEBHOOK, content=body, headers=signed(body))
    # pretend Zoho accepted the first transfer, then reports it failed
    task = (await tasks(db_session))[0]
    task_id = task.id
    await db_session.execute(
        text(
            "UPDATE payment_tasks SET status = 'done', provider_ref = '777', attempts = 1"
            " WHERE id = :id"
        ).bindparams(id=task.id)
    )
    db_session.add(
        LedgerEntry(
            organization_id=task.organization_id,
            mall_id=task.mall_id,
            store_id=task.store_id,
            customer_order_id=task.customer_order_id,
            store_order_id=task.store_order_id,
            kind="transfer",
            amount_paise=task.amount_paise,
            provider="zoho",
            provider_ref="777",
        )
    )
    await db_session.flush()
    event = json.dumps(
        {
            "event_id": "evt-f",
            "event_type": "transfer.failed",
            "event_object": {"transfer_details": {"transfer_id": "777", "failure_code": "kyc"}},
        }
    ).encode()
    for _ in range(2):
        r = await client.post(WEBHOOK, content=event, headers=signed(event))
        assert r.status_code == 200
    after = next(t for t in await tasks(db_session) if t.id == task_id)
    assert after.status is TaskStatus.FAILED and "kyc" in (after.last_error or "")
    assert (await ledger(db_session)).get("transfer", 0) == 0  # corrected once, not twice
