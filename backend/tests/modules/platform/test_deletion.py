"""Deleting tenants: platform admins only, with their password, and never while orders are open."""

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from mallt.core.rbac import Scope
from mallt.core.security import new_totp_secret
from tests.factories import make_staff
from tests.helpers import confirmed, staff_headers
from tests.modules.catalog.conftest import World, product_body, world  # noqa: F401
from tests.modules.orders.conftest import alice, menu, payments  # noqa: F401
from tests.modules.orders.test_orders import place

ADMIN = "/api/v1/admin"
CONFIRM = "/api/v1/auth/staff/confirm"


@pytest.fixture
async def root(client: httpx.AsyncClient, db_session: AsyncSession) -> dict[str, str]:
    secret = new_totp_secret()
    await make_staff(db_session, "root", [("platform_admin", Scope.platform())], totp_secret=secret)
    return await staff_headers(client, "root", totp_secret=secret)


async def test_wrong_password_gives_no_token(
    client: httpx.AsyncClient,
    root: dict,
) -> None:
    r = await client.post(CONFIRM, json={"password": "not-it-at-all"}, headers=root)
    # 400, so the browser does not take it for an expired session.
    assert r.status_code == 400 and r.json()["code"] == "wrong_password"


async def test_password_guesses_are_limited(client: httpx.AsyncClient, root: dict) -> None:
    for _ in range(10):
        await client.post(CONFIRM, json={"password": "guess-guess"}, headers=root)
    r = await client.post(CONFIRM, json={"password": "Passw0rd!!"}, headers=root)
    assert r.status_code == 429


async def test_a_delete_needs_the_password_and_a_token_works_once(
    client: httpx.AsyncClient,
    world: World,  # noqa: F811
    root: dict,
) -> None:
    one, two = f"{ADMIN}/stores/{world.store.id}", f"{ADMIN}/stores/{world.other_store.id}"
    refused = await client.delete(one, headers=root)
    assert refused.status_code == 403 and refused.json()["code"] == "password_required"
    bogus = await client.delete(one, headers={**root, "X-Confirm-Token": "made-up"})
    assert bogus.status_code == 403
    h = await confirmed(client, root)
    assert (await client.delete(one, headers=h)).status_code == 204
    assert (await client.delete(two, headers=h)).status_code == 403  # used up


async def test_someone_elses_token_is_useless(
    client: httpx.AsyncClient,
    world: World,  # noqa: F811
    root: dict,
) -> None:
    theirs = (await confirmed(client, world.org_owner))["X-Confirm-Token"]
    r = await client.delete(
        f"{ADMIN}/stores/{world.store.id}", headers={**root, "X-Confirm-Token": theirs}
    )
    assert r.status_code == 403


async def test_only_a_platform_admin_deletes_tenants(
    client: httpx.AsyncClient,
    world: World,  # noqa: F811
) -> None:
    for path in (f"orgs/{world.org.id}", f"malls/{world.mall.id}", f"stores/{world.store.id}"):
        own = await client.delete(
            f"{ADMIN}/{path}", headers=await confirmed(client, world.org_owner)
        )
        assert own.status_code == 403 and own.json()["code"] == "missing_permission"
        # Another organization's staff can't even tell that it exists.
        r = await client.delete(f"{ADMIN}/{path}", headers=await confirmed(client, world.outsider))
        assert r.status_code == 404


async def test_deleted_store_disappears_and_its_address_is_free_again(
    client: httpx.AsyncClient,
    world: World,  # noqa: F811
    root: dict,
) -> None:
    url = f"{ADMIN}/stores/{world.store.id}"
    assert (await client.delete(url, headers=await confirmed(client, root))).status_code == 204
    assert (await client.delete(url, headers=await confirmed(client, root))).status_code == 404

    assert (await client.get(f"/api/v1/stores/{world.store.id}", headers=root)).status_code == 404
    stores = f"/api/v1/malls/{world.mall.id}/stores"
    names = [s["slug"] for s in (await client.get(stores, headers=root)).json()]
    assert names == ["chai-point"]
    public = (await client.get("/api/v1/public/malls/phoenix-pune")).json()
    assert [s["slug"] for s in public["stores"]] == ["chai-point"]
    # Its owner keeps the account but has no role left.
    me = await client.get("/api/v1/auth/staff/me", headers=world.owner)
    assert me.status_code == 200 and me.json()["grants"] == []

    again = await client.post(
        stores, json={"name": "Burger Hub", "slug": "burger-hub"}, headers=root
    )
    assert again.status_code == 201
    audit = (await client.get(f"{ADMIN}/audit", headers=root)).json()["items"]
    row = next(a for a in audit if a["action"] == "store.deleted")
    assert row["before"]["slug"] == "burger-hub"


async def test_deleting_an_organization_takes_everything_beneath_it_only(
    client: httpx.AsyncClient,
    world: World,  # noqa: F811
    root: dict,
) -> None:
    r = await client.delete(f"{ADMIN}/orgs/{world.org.id}", headers=await confirmed(client, root))
    assert r.status_code == 204
    orgs = (await client.get(f"{ADMIN}/directory", headers=root)).json()["orgs"]
    assert [o["slug"] for o in orgs] == ["elsewhere"]
    listed = (await client.get("/api/v1/orgs", headers=root)).json()["items"]
    assert [o["slug"] for o in listed] == ["elsewhere"]
    for gone in (f"orgs/{world.org.id}", f"malls/{world.mall.id}", f"stores/{world.store.id}"):
        assert (await client.get(f"/api/v1/{gone}", headers=root)).status_code == 404
    assert (await client.get("/api/v1/public/malls/phoenix-pune")).status_code == 404
    assert (await client.get("/api/v1/public/malls/elsewhere-mall")).status_code == 200


async def test_open_orders_and_moving_money_block_the_delete(
    client: httpx.AsyncClient,
    world: World,  # noqa: F811
    root: dict,
    menu,  # noqa: F811
    alice: dict,  # noqa: F811
    payments,  # noqa: F811
    db_session: AsyncSession,
) -> None:
    await place(client, alice, menu)
    orders = (await client.get("/api/v1/orders", headers=alice)).json()
    order = (orders["items"])[0]
    h = await confirmed(client, root)
    for path in (f"stores/{world.store.id}", f"malls/{world.mall.id}", f"orgs/{world.org.id}"):
        r = await client.delete(f"{ADMIN}/{path}", headers=h)
        assert r.status_code == 409 and r.json()["code"] == "orders_in_progress"

    await db_session.execute(text("UPDATE store_orders SET status = 'picked_up'"))
    await db_session.execute(text("UPDATE payment_tasks SET status = 'failed'"))
    await db_session.commit()
    r = await client.delete(f"{ADMIN}/malls/{world.mall.id}", headers=h)
    assert r.status_code == 409 and r.json()["code"] == "money_in_progress"

    await db_session.execute(text("UPDATE payment_tasks SET status = 'done'"))
    await db_session.commit()
    # None of the refusals used up the confirmation.
    assert (await client.delete(f"{ADMIN}/malls/{world.mall.id}", headers=h)).status_code == 204
    # The customer still has their receipt; it just no longer links to the mall.
    mine = await client.get(f"/api/v1/orders/{order['id']}", headers=alice)
    assert mine.status_code == 200 and mine.json()["mall_slug"] is None


async def test_dishes_and_sections_ask_for_the_owners_password(
    client: httpx.AsyncClient,
    world: World,  # noqa: F811
) -> None:
    base = f"/api/v1/stores/{world.store.id}"
    dish = (await client.post(f"{base}/products", json=product_body(), headers=world.owner)).json()
    section = (
        await client.post(f"{base}/categories", json={"name": "Mains"}, headers=world.owner)
    ).json()
    for url in (f"{base}/products/{dish['id']}", f"{base}/categories/{section['id']}"):
        r = await client.delete(url, headers=world.owner)
        assert r.status_code == 403 and r.json()["code"] == "password_required"
        ok = await client.delete(url, headers=await confirmed(client, world.owner))
        assert ok.status_code == 204
