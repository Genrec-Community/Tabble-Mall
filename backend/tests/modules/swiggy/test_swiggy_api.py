"""Delivery by Swiggy, against a stand-in for Swiggy's servers (shapes from their reference docs)."""

import json
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from mallt.modules.swiggy.client import SwiggyClient, challenge_for, read_tool_data
from mallt.modules.swiggy.service import to_paise
from tests.factories import FakeSms
from tests.helpers import customer_headers

BASE = "/api/v1/swiggy"
PHONE_A, PHONE_B = "9876500001", "9876500002"


class FakeSwiggy:
    """Just enough of mcp.swiggy.com: registration, token exchange/refresh and Food tools."""

    def __init__(self) -> None:
        self.valid = {"tok-1"}
        self.calls: list[tuple[str, dict[str, Any]]] = []
        self.cart: list[dict[str, Any]] = []
        self.methods: list[str] | None = ["Cash", "UPI"]
        self.orders = 0
        self.fail_order_with: int | None = None
        self.challenge = ""
        self.registered: list[str] = []

    def authorize(self, url: str) -> str:
        """What the Swiggy sign-in page does: remember the challenge, hand back a code."""
        q = parse_qs(urlparse(url).query)
        assert q["code_challenge_method"] == ["S256"] and q["scope"] == ["mcp:tools"]
        self.challenge = q["code_challenge"][0]
        return q["state"][0]

    def __call__(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        path = request.url.path
        if path == "/auth/register":
            self.registered += body["redirect_uris"]
            return httpx.Response(201, json={"client_id": "swiggy-mcp"})
        if path == "/auth/token":
            if body["grant_type"] == "refresh_token":
                if body["refresh_token"] != "ref-1":
                    return httpx.Response(400, json={"error": "invalid_grant"})
                self.valid = {"tok-2"}
                return httpx.Response(
                    200, json={"access_token": "tok-2", "refresh_token": "ref-2", "expires_in": 9}
                )
            if (
                body["code"] != "good-code"
                or challenge_for(body["code_verifier"]) != self.challenge
            ):
                return httpx.Response(400, json={"error": "invalid_grant"})
            return httpx.Response(
                200, json={"access_token": "tok-1", "refresh_token": "ref-1", "expires_in": 432000}
            )
        assert path == "/food"
        token = request.headers["authorization"].removeprefix("Bearer ")
        if token not in self.valid:
            return httpx.Response(401, json={"error": "invalid_token"})
        name, args = body["params"]["name"], body["params"]["arguments"]
        self.calls.append((name, args))
        return self.tool(name, args, body["id"])

    def ok(self, rid: str, data: dict[str, Any]) -> httpx.Response:
        result = {"content": [{"type": "text", "text": "A summary."}], "structuredContent": data}
        return httpx.Response(200, json={"jsonrpc": "2.0", "id": rid, "result": result})

    def tool(self, name: str, args: dict[str, Any], rid: str) -> httpx.Response:
        if name == "get_addresses":
            return self.ok(
                rid,
                {
                    "addresses": [
                        {"id": "addr1", "addressLine": "12 MG Road", "addressCategory": "Home"}
                    ],
                    "pagination": {"hasMore": False},
                    "resolution": {"defaultAddressId": "addr1"},
                },
            )
        if name == "search_restaurants":
            return self.ok(
                rid,
                {
                    "restaurants": [
                        {
                            "id": "r1",
                            "name": "Burger Hub",
                            "cuisines": ["Burgers"],
                            "avgRating": 4.3,
                            "deliveryTimeMinutes": 30,
                            "availabilityStatus": "OPEN",
                        },
                        {"name": "No id, dropped", "cuisines": []},
                    ],
                    "dishes": [],
                    "query": args["query"],
                },
            )
        if name == "get_restaurant_menu":
            return self.ok(
                rid,
                {
                    "restaurant": {"id": "r1", "name": "Burger Hub", "isOpen": True},
                    "categories": [
                        {
                            "title": "Burgers",
                            "hasMoreItems": True,
                            "items": [
                                {"id": "i1", "name": "Veg Burger", "price": 129.5, "inStock": 1},
                                {"id": "i2", "name": "Combo", "price": 249, "hasVariants": True},
                                {"id": "i3", "name": "Gone", "price": 99, "inStock": 0},
                            ],
                        },
                        {
                            "title": "Sides",
                            "subcategories": [
                                {"title": "Fries", "items": [{"id": "i4", "name": "Fries"}]}
                            ],
                        },
                    ],
                    "page": 1,
                    "hasMore": False,
                },
            )
        if name == "update_food_cart":
            self.cart = args["cartItems"]
            return self.ok(rid, {"data": {"result": "ok"}})
        if name == "get_food_cart":
            total = sum(129.5 * i["quantity"] for i in self.cart)
            data: dict[str, Any] = {
                "data": {
                    "restaurant": {"id": "r1", "name": "Burger Hub"},
                    "items": [
                        {
                            "menu_item_id": i["menu_item_id"],
                            "name": "Veg Burger",
                            "quantity": i["quantity"],
                            "subtotal": 129.5 * i["quantity"],
                            "total": 129.5 * i["quantity"],
                            "final_price": 129.5 * i["quantity"],
                        }
                        for i in self.cart
                    ],
                    "pricing": {
                        "item_total": total,
                        "delivery_charge": 30,
                        "taxes_and_charges": 10.25,
                        "to_pay": total + 40.25,
                    },
                },
                "addressId": args["addressId"],
            }
            if self.methods is not None:
                data["availablePaymentMethods"] = self.methods
            return self.ok(rid, data)
        if name == "place_food_order":
            if self.fail_order_with:
                return httpx.Response(self.fail_order_with, text="upstream")
            self.orders += 1
            return self.ok(
                rid,
                {
                    "orderId": "ord-77",
                    "status": "CONFIRMED",
                    "normalizedStatus": "success",
                    "restaurantName": "Burger Hub",
                    "totalAmount": "169.75",
                    "estimatedDelivery": "30-35 mins",
                },
            )
        if name == "track_food_order":
            return self.ok(
                rid,
                {
                    "orders": [
                        {
                            "orderId": "ord-77",
                            "title": "Preparing your order",
                            "subtitle": "Burger Hub",
                            "etaText": "25 mins",
                            "orderStatus": "PREPARING",
                        }
                    ]
                },
            )
        result = {
            "isError": True,
            "structuredContent": {"success": False, "error": {"message": "Restaurant is closed"}},
        }
        return httpx.Response(200, json={"jsonrpc": "2.0", "id": rid, "result": result})


@pytest.fixture
def swiggy(app: FastAPI) -> FakeSwiggy:
    fake = FakeSwiggy()
    app.state.swiggy = SwiggyClient("https://swiggy.test", transport=httpx.MockTransport(fake))
    return fake


@pytest.fixture
async def on(db_session: AsyncSession) -> None:
    await db_session.execute(
        text(
            "INSERT INTO platform_features (key, enabled, updated_at)"
            " VALUES ('swiggy_delivery', true, now())"
        )
    )
    await db_session.commit()


async def connect(client: httpx.AsyncClient, swiggy: FakeSwiggy, headers: dict[str, str]) -> None:
    r = await client.post(
        f"{BASE}/connect", json={"return_to": "/m/phoenix-pune/delivery"}, headers=headers
    )
    assert r.status_code == 200, r.text
    state = swiggy.authorize(r.json()["authorize_url"])
    r = await client.post(
        f"{BASE}/callback", json={"code": "good-code", "state": state}, headers=headers
    )
    assert r.status_code == 200, r.text
    assert r.json() == {"return_to": "/m/phoenix-pune/delivery"}


CART = {
    "address_id": "addr1",
    "restaurant_id": "r1",
    "restaurant_name": "Burger Hub",
    "items": [{"menu_item_id": "i1", "quantity": 1}],
}


def test_rupees_become_paise() -> None:
    assert to_paise(129.5) == 12950
    assert to_paise("169.75") == 16975
    assert to_paise(249) == 24900
    assert to_paise(None) is None
    assert to_paise("n/a") is None


def test_text_envelope_is_read_when_structured_content_is_missing() -> None:
    result = {
        "content": [
            {"type": "text", "text": json.dumps({"success": True, "data": {"a": 1}, "b": 2})}
        ]
    }
    assert read_tool_data(result) == {"a": 1, "b": 2}


async def test_switched_off_by_default(
    client: httpx.AsyncClient, sms: FakeSms, swiggy: FakeSwiggy
) -> None:
    headers = await customer_headers(client, sms, PHONE_A)
    for method, path in (("GET", "/status"), ("POST", "/connect"), ("GET", "/addresses")):
        r = await client.request(
            method, BASE + path, headers=headers, json={} if method == "POST" else None
        )
        assert r.status_code == 404 and r.json()["code"] == "feature_off", path
    assert swiggy.calls == [] and swiggy.registered == []


async def test_needs_a_signed_in_customer(client: httpx.AsyncClient, on: None) -> None:
    assert (await client.get(f"{BASE}/status")).status_code == 401


async def test_sign_in_then_browse(
    client: httpx.AsyncClient, sms: FakeSms, swiggy: FakeSwiggy, on: None, app: FastAPI
) -> None:
    headers = await customer_headers(client, sms, PHONE_A)
    assert (await client.get(f"{BASE}/status", headers=headers)).json() == {"connected": False}
    r = await client.get(f"{BASE}/addresses", headers=headers)
    assert r.status_code == 409 and r.json()["code"] == "swiggy_not_connected"

    await connect(client, swiggy, headers)
    assert swiggy.registered == ["http://localhost:8080/delivery/swiggy/callback"]
    assert (await client.get(f"{BASE}/status", headers=headers)).json() == {"connected": True}
    # The token is stored encrypted, never as plain text.
    stored = await app.state.kv.get(f"swiggy:link:{await _customer_id(client, headers)}")
    assert stored and "tok-1" not in stored

    r = await client.get(f"{BASE}/addresses", headers=headers)
    assert r.json() == {
        "addresses": [{"id": "addr1", "line": "12 MG Road", "label": "Home"}],
        "default_address_id": "addr1",
        "has_more": False,
    }
    r = await client.get(
        f"{BASE}/restaurants",
        params={"address_id": "addr1", "query": "Burger Hub"},
        headers=headers,
    )
    assert [x["name"] for x in r.json()["restaurants"]] == ["Burger Hub"]
    assert r.json()["restaurants"][0]["delivery_time"] == "30 min"

    r = await client.get(
        f"{BASE}/restaurants/r1/menu", params={"address_id": "addr1"}, headers=headers
    )
    menu = r.json()
    assert [c["title"] for c in menu["categories"]] == ["Burgers", "Sides: Fries"]
    burger, combo, gone = menu["categories"][0]["items"]
    assert burger["price_paise"] == 12950 and burger["in_stock"] and not burger["customisable"]
    assert combo["customisable"] and not gone["in_stock"]
    assert menu["categories"][0]["more_on_swiggy"] is True


async def _customer_id(client: httpx.AsyncClient, headers: dict[str, str]) -> str:
    r = await client.get("/api/v1/auth/customer/me", headers=headers)
    assert r.status_code == 200, r.text
    return str(r.json()["id"])


async def test_another_customer_cannot_finish_my_sign_in_or_use_my_link(
    client: httpx.AsyncClient, sms: FakeSms, swiggy: FakeSwiggy, on: None
) -> None:
    a = await customer_headers(client, sms, PHONE_A)
    b = await customer_headers(client, sms, PHONE_B)
    r = await client.post(f"{BASE}/connect", json={"return_to": "/"}, headers=a)
    state = swiggy.authorize(r.json()["authorize_url"])
    r = await client.post(f"{BASE}/callback", json={"code": "good-code", "state": state}, headers=b)
    assert r.status_code == 400 and r.json()["code"] == "swiggy_state"
    # The state is single use: A can't replay it either.
    r = await client.post(f"{BASE}/callback", json={"code": "good-code", "state": state}, headers=a)
    assert r.status_code == 400

    await connect(client, swiggy, a)
    assert (await client.get(f"{BASE}/status", headers=b)).json() == {"connected": False}
    assert (await client.get(f"{BASE}/addresses", headers=b)).status_code == 409


async def test_return_to_must_be_a_path_on_this_site(
    client: httpx.AsyncClient, sms: FakeSms, swiggy: FakeSwiggy, on: None
) -> None:
    headers = await customer_headers(client, sms, PHONE_A)
    for bad in ("https://evil.example/", "//evil.example", "m/x"):
        r = await client.post(f"{BASE}/connect", json={"return_to": bad}, headers=headers)
        assert r.status_code == 400, bad


async def test_expired_token_is_refreshed_once_then_sign_in_is_asked_again(
    client: httpx.AsyncClient, sms: FakeSms, swiggy: FakeSwiggy, on: None
) -> None:
    headers = await customer_headers(client, sms, PHONE_A)
    await connect(client, swiggy, headers)
    swiggy.valid = set()  # tok-1 expired; ref-1 still works
    assert (await client.get(f"{BASE}/addresses", headers=headers)).status_code == 200
    swiggy.valid = set()  # tok-2 revoked; ref-2 is not accepted
    r = await client.get(f"{BASE}/addresses", headers=headers)
    assert r.status_code == 409 and r.json()["code"] == "swiggy_not_connected"
    assert (await client.get(f"{BASE}/status", headers=headers)).json() == {"connected": False}


async def test_cart_and_order_need_the_total_the_customer_confirmed(
    client: httpx.AsyncClient, sms: FakeSms, swiggy: FakeSwiggy, on: None
) -> None:
    headers = await customer_headers(client, sms, PHONE_A)
    await connect(client, swiggy, headers)
    r = await client.put(f"{BASE}/cart", json=CART, headers=headers)
    assert r.status_code == 200, r.text
    cart = r.json()
    assert cart["to_pay_paise"] == 16975 and cart["delivery_paise"] == 3000
    assert cart["taxes_paise"] == 1025 and cart["can_order"] and cart["cash_available"]
    assert cart["items"] == [
        {
            "menu_item_id": "i1",
            "name": "Veg Burger",
            "quantity": 1,
            "total_paise": 12950,
            "in_stock": True,
        }
    ]

    order = {"address_id": "addr1", "confirmed_to_pay_paise": 16000}
    r = await client.post(f"{BASE}/orders", json=order, headers=headers)
    assert r.status_code == 409 and r.json()["code"] == "swiggy_cart_changed"
    assert r.json()["to_pay_paise"] == 16975 and swiggy.orders == 0

    order["confirmed_to_pay_paise"] = 16975
    r = await client.post(f"{BASE}/orders", json=order, headers=headers)
    assert r.status_code == 201, r.text
    assert r.json() == {
        "order_id": "ord-77",
        "status": "CONFIRMED",
        "restaurant_name": "Burger Hub",
        "total_paise": 16975,
        "eta": "30-35 mins",
        "track_url": "https://www.swiggy.com/track-order/ord-77",
    }
    assert swiggy.calls[-1] == ("place_food_order", {"addressId": "addr1", "paymentMethod": "Cash"})

    r = await client.get(f"{BASE}/orders/ord-77", headers=headers)
    assert r.json()["status"] == "PREPARING" and r.json()["eta"] == "25 mins"
    r = await client.get(f"{BASE}/orders/other", headers=headers)
    assert r.json()["status"] == "NOT_ACTIVE"


async def test_order_limits(
    client: httpx.AsyncClient, sms: FakeSms, swiggy: FakeSwiggy, on: None
) -> None:
    headers = await customer_headers(client, sms, PHONE_A)
    await connect(client, swiggy, headers)

    r = await client.post(
        f"{BASE}/orders", json={"address_id": "addr1", "confirmed_to_pay_paise": 1}, headers=headers
    )
    assert r.status_code == 409 and r.json()["code"] == "swiggy_cart_empty"

    big = {**CART, "items": [{"menu_item_id": "i1", "quantity": 8}]}  # 8 x 129.50 + 40.25
    cart = (await client.put(f"{BASE}/cart", json=big, headers=headers)).json()
    assert cart["to_pay_paise"] == 107625 and not cart["can_order"]
    r = await client.post(
        f"{BASE}/orders",
        json={"address_id": "addr1", "confirmed_to_pay_paise": 107625},
        headers=headers,
    )
    assert r.status_code == 422 and r.json()["code"] == "swiggy_over_limit"

    swiggy.methods = ["UPI"]
    cart = (await client.put(f"{BASE}/cart", json=CART, headers=headers)).json()
    assert not cart["cash_available"] and not cart["can_order"]
    r = await client.post(
        f"{BASE}/orders",
        json={"address_id": "addr1", "confirmed_to_pay_paise": 16975},
        headers=headers,
    )
    assert r.status_code == 422 and r.json()["code"] == "swiggy_no_cash"
    assert swiggy.orders == 0


async def test_a_lost_order_reply_is_never_retried(
    client: httpx.AsyncClient, sms: FakeSms, swiggy: FakeSwiggy, on: None
) -> None:
    headers = await customer_headers(client, sms, PHONE_A)
    await connect(client, swiggy, headers)
    await client.put(f"{BASE}/cart", json=CART, headers=headers)
    swiggy.fail_order_with = 504
    r = await client.post(
        f"{BASE}/orders",
        json={"address_id": "addr1", "confirmed_to_pay_paise": 16975},
        headers=headers,
    )
    assert r.status_code == 502 and r.json()["code"] == "swiggy_order_unknown"
    assert [name for name, _ in swiggy.calls].count("place_food_order") == 1


async def test_swiggys_own_refusal_is_passed_on(
    client: httpx.AsyncClient, sms: FakeSms, swiggy: FakeSwiggy, on: None, app: FastAPI
) -> None:
    headers = await customer_headers(client, sms, PHONE_A)
    await connect(client, swiggy, headers)
    original = swiggy.tool
    swiggy.tool = lambda name, args, rid: original("closed", args, rid)  # type: ignore[method-assign]
    r = await client.get(
        f"{BASE}/restaurants/r1/menu", params={"address_id": "addr1"}, headers=headers
    )
    assert r.status_code == 422
    assert r.json()["code"] == "swiggy_refused" and r.json()["detail"] == "Restaurant is closed"


async def test_disconnect_forgets_the_token(
    client: httpx.AsyncClient, sms: FakeSms, swiggy: FakeSwiggy, on: None
) -> None:
    headers = await customer_headers(client, sms, PHONE_A)
    await connect(client, swiggy, headers)
    assert (await client.post(f"{BASE}/disconnect", headers=headers)).status_code == 204
    assert (await client.get(f"{BASE}/status", headers=headers)).json() == {"connected": False}
