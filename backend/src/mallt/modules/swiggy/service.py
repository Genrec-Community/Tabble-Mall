"""Food delivery by Swiggy, for a customer who signs in to their own Swiggy account.

MallT only relays: the customer's Swiggy account places and pays for the order (cash on
delivery), Swiggy delivers it, and MallT stores nothing about it. What we keep is the customer's
Swiggy token, encrypted, in the key-value store until it expires or they disconnect.

Rules from Swiggy's builder terms that this file enforces:
- no order without the customer confirming the items and total (``confirmed_to_pay_paise``);
- ``place_food_order`` is never retried (Swiggy does not de-duplicate it);
- menus and prices are fetched live per request and never stored.
"""

import base64
import hashlib
import json
import re
import secrets
import uuid
from collections.abc import Awaitable
from decimal import Decimal
from typing import Any

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy.ext.asyncio import AsyncSession

from mallt.core import ratelimit
from mallt.core.config import Settings
from mallt.core.errors import AppError, BadRequest, Conflict, RateLimited, Unprocessable
from mallt.core.kv import KV
from mallt.modules.platform.service import FeatureService
from mallt.modules.swiggy.client import (
    SwiggyAuthError,
    SwiggyClient,
    SwiggyError,
    SwiggyUnavailable,
    Tokens,
    new_verifier,
)
from mallt.modules.swiggy.schemas import (
    SwiggyAddressesOut,
    SwiggyAddressOut,
    SwiggyCartIn,
    SwiggyCartLineOut,
    SwiggyCartOut,
    SwiggyCategoryOut,
    SwiggyDishOut,
    SwiggyMenuOut,
    SwiggyOrderOut,
    SwiggyRestaurantOut,
    SwiggyRestaurantsOut,
    SwiggyTrackOut,
)

FEATURE = "swiggy_delivery"
SERVER = "food"
STATE_TTL_S = 600
LINK_TTL_S = 30 * 86_400  # Swiggy's refresh tokens live 30 days from each refresh
CLIENT_TTL_S = 30 * 86_400
# Swiggy's order recipe caps carts placed this way at Rs 1,000.
MAX_ORDER_PAISE = 100_000
_CASH = re.compile(r"cash|cod", re.IGNORECASE)


class BadGateway(AppError):
    status, default_code, default_title = 502, "swiggy_unavailable", "Bad Gateway"


def to_paise(value: Any) -> int | None:
    """Swiggy quotes rupees (120 or 120.5 or "120.50"); MallT keeps integer paise."""
    if value is None or isinstance(value, bool):
        return None
    try:
        return int((Decimal(str(value)) * 100).to_integral_value())
    except ArithmeticError:
        return None


def track_url(order_id: str) -> str:
    return f"https://www.swiggy.com/track-order/{order_id}"


def _dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _str(value: Any) -> str | None:
    return value if isinstance(value, str) and value else None


class SwiggyService:
    def __init__(
        self, session: AsyncSession, kv: KV, client: SwiggyClient, settings: Settings
    ) -> None:
        self.features = FeatureService(session)
        self.kv = kv
        self.client = client
        self.settings = settings
        key = settings.swiggy_token_key or settings.jwt_secret
        digest = hashlib.sha256(f"swiggy-token:{key}".encode()).digest()
        self._box = Fernet(base64.urlsafe_b64encode(digest))

    @property
    def redirect_uri(self) -> str:
        return self.settings.swiggy_redirect_uri or (
            f"{self.settings.public_site_url}/delivery/swiggy/callback"
        )

    # --- Sign-in -----------------------------------------------------------------------------

    def _link_key(self, customer_id: uuid.UUID) -> str:
        return f"swiggy:link:{customer_id}"

    async def _save(self, customer_id: uuid.UUID, tokens: Tokens) -> None:
        raw = json.dumps({"a": tokens.access_token, "r": tokens.refresh_token})
        sealed = self._box.encrypt(raw.encode()).decode()
        await self.kv.set(self._link_key(customer_id), sealed, LINK_TTL_S)

    async def _load(self, customer_id: uuid.UUID) -> tuple[str, str | None] | None:
        sealed = await self.kv.get(self._link_key(customer_id))
        if sealed is None:
            return None
        try:
            data = json.loads(self._box.decrypt(sealed.encode()))
        except (InvalidToken, ValueError):
            await self.kv.delete(self._link_key(customer_id))
            return None
        return data["a"], data.get("r")

    async def status(self, customer_id: uuid.UUID) -> bool:
        await self.features.require(FEATURE)
        return await self._load(customer_id) is not None

    async def _client_id(self) -> str:
        key = f"swiggy:client:{hashlib.sha256(self.redirect_uri.encode()).hexdigest()[:16]}"
        if cached := await self.kv.get(key):
            return cached
        client_id = await self._guard(self.client.register(self.redirect_uri))
        await self.kv.set(key, client_id, CLIENT_TTL_S)
        return client_id

    async def connect(self, customer_id: uuid.UUID, return_to: str) -> str:
        await self.features.require(FEATURE)
        if not return_to.startswith("/") or return_to.startswith("//") or "\\" in return_to:
            raise BadRequest("bad_return_to", "return_to must be a path on this site.")
        await ratelimit.hit(self.kv, f"swiggy:connect:{customer_id}", 10, 600)
        client_id = await self._client_id()
        state, verifier = secrets.token_urlsafe(24), new_verifier()
        await self.kv.set(
            f"swiggy:state:{state}",
            json.dumps(
                {"c": str(customer_id), "v": verifier, "to": return_to, "client": client_id}
            ),
            STATE_TTL_S,
        )
        return self.client.authorize_url(client_id, self.redirect_uri, state, verifier)

    async def callback(self, customer_id: uuid.UUID, code: str, state: str) -> str:
        await self.features.require(FEATURE)
        key = f"swiggy:state:{state}"
        raw = await self.kv.get(key)
        await self.kv.delete(key)  # single use
        saved = json.loads(raw) if raw else None
        if saved is None or saved["c"] != str(customer_id):
            raise BadRequest("swiggy_state", "That Swiggy sign-in has expired. Please try again.")
        tokens = await self._guard(
            self.client.exchange(
                client_id=saved["client"],
                code=code,
                verifier=saved["v"],
                redirect_uri=self.redirect_uri,
            )
        )
        await self._save(customer_id, tokens)
        return str(saved["to"])

    async def disconnect(self, customer_id: uuid.UUID) -> None:
        await self.kv.delete(self._link_key(customer_id))

    # --- Calling Swiggy ----------------------------------------------------------------------

    async def _guard[T](self, call: Awaitable[T]) -> T:
        """Turn Swiggy client errors into this API's problem responses."""
        try:
            return await call
        except SwiggyError as exc:
            raise _problem(exc) from exc

    async def _tool(
        self, customer_id: uuid.UUID, name: str, arguments: dict[str, Any]
    ) -> dict[str, Any]:
        """Call a Food tool as this customer, refreshing their token once if it has expired."""
        link = await self._load(customer_id)
        if link is None:
            raise Conflict("swiggy_not_connected", "Sign in to Swiggy to continue.")
        access, refresh = link
        try:
            return await self.client.call_tool(SERVER, access, name, arguments)
        except SwiggyAuthError:
            if refresh is None:
                await self.disconnect(customer_id)
                raise
        try:
            tokens = await self.client.refresh(refresh)
        except SwiggyAuthError:
            await self.disconnect(customer_id)
            raise
        await self._save(customer_id, tokens)
        # The first attempt was rejected before doing anything, so calling again is safe.
        return await self.client.call_tool(SERVER, tokens.access_token, name, arguments)

    async def _read(
        self, customer_id: uuid.UUID, name: str, arguments: dict[str, Any]
    ) -> dict[str, Any]:
        await self.features.require(FEATURE)
        await ratelimit.hit(self.kv, f"swiggy:calls:{customer_id}", 60, 60, "swiggy_busy")
        return await self._guard(self._tool(customer_id, name, arguments))

    # --- Browse ------------------------------------------------------------------------------

    async def addresses(self, customer_id: uuid.UUID) -> SwiggyAddressesOut:
        data = await self._read(customer_id, "get_addresses", {})
        rows = [a for a in data.get("addresses") or [] if isinstance(a, dict) and _str(a.get("id"))]
        resolution = data.get("resolution") or {}
        pagination = data.get("pagination") or {}
        return SwiggyAddressesOut(
            addresses=[
                SwiggyAddressOut(
                    id=a["id"],
                    line=_str(a.get("addressLine")) or "Saved address",
                    label=_str(a.get("addressTag")) or _str(a.get("addressCategory")),
                )
                for a in rows
            ],
            default_address_id=_str(resolution.get("defaultAddressId")),
            has_more=bool(pagination.get("hasMore")),
        )

    async def restaurants(
        self, customer_id: uuid.UUID, address_id: str, query: str
    ) -> SwiggyRestaurantsOut:
        data = await self._read(
            customer_id, "search_restaurants", {"addressId": address_id, "query": query}
        )
        out = []
        for r in data.get("restaurants") or []:
            if not isinstance(r, dict) or not _str(r.get("id")) or not _str(r.get("name")):
                continue
            status = (_str(r.get("availabilityStatus")) or "OPEN").upper()
            rating = r.get("avgRating")
            minutes = r.get("deliveryTimeMinutes")
            out.append(
                SwiggyRestaurantOut(
                    id=r["id"],
                    name=r["name"],
                    cuisines=[c for c in r.get("cuisines") or [] if isinstance(c, str)][:4],
                    area=_str(r.get("areaName")),
                    rating=float(rating) if isinstance(rating, (int, float)) else None,
                    delivery_time=_str(r.get("deliveryTimeRange"))
                    or (f"{int(minutes)} min" if isinstance(minutes, (int, float)) else None),
                    open=status == "OPEN",
                    image_url=_str(r.get("imageUrl")),
                )
            )
        return SwiggyRestaurantsOut(restaurants=out)

    async def menu(
        self, customer_id: uuid.UUID, address_id: str, restaurant_id: str, page: int
    ) -> SwiggyMenuOut:
        data = await self._read(
            customer_id,
            "get_restaurant_menu",
            {"addressId": address_id, "restaurantId": restaurant_id, "page": page, "pageSize": 8},
        )
        restaurant = data.get("restaurant") or {}
        categories: list[SwiggyCategoryOut] = []
        for cat in data.get("categories") or []:
            if not isinstance(cat, dict):
                continue
            title = _str(cat.get("title")) or "Menu"
            subs = cat.get("subcategories")
            if isinstance(subs, list):
                for sub in subs:
                    if isinstance(sub, dict):
                        name = f"{title}: {_str(sub.get('title')) or ''}".rstrip(": ")
                        categories.append(_category(name, sub))
            else:
                categories.append(_category(title, cat))
        return SwiggyMenuOut(
            restaurant_id=_str(restaurant.get("id")) or restaurant_id,
            restaurant_name=_str(restaurant.get("name")) or "Restaurant",
            open=restaurant.get("isOpen") is not False,
            categories=[c for c in categories if c.items],
            page=int(data.get("page") or page),
            has_more=bool(data.get("hasMore")),
        )

    # --- Cart and order ----------------------------------------------------------------------

    async def set_cart(self, customer_id: uuid.UUID, body: SwiggyCartIn) -> SwiggyCartOut:
        # update_food_cart sets the whole cart, so sending it again after a refresh is harmless.
        await self._read(
            customer_id,
            "update_food_cart",
            {
                "addressId": body.address_id,
                "restaurantId": body.restaurant_id,
                "restaurantName": body.restaurant_name,
                "cartItems": [
                    {"menu_item_id": i.menu_item_id, "quantity": i.quantity} for i in body.items
                ],
            },
        )
        return await self.cart(customer_id, body.address_id, body.restaurant_name)

    async def cart(
        self, customer_id: uuid.UUID, address_id: str, restaurant_name: str | None = None
    ) -> SwiggyCartOut:
        args: dict[str, Any] = {"addressId": address_id}
        if restaurant_name:
            args["restaurantName"] = restaurant_name
        data = await self._read(customer_id, "get_food_cart", args)
        return _cart(data, restaurant_name)[0]

    async def place_order(
        self, customer_id: uuid.UUID, address_id: str, confirmed_to_pay_paise: int
    ) -> SwiggyOrderOut:
        await self.features.require(FEATURE)
        await ratelimit.hit(self.kv, f"swiggy:orders:{customer_id}", 5, 600, "swiggy_busy")
        data = await self._read(customer_id, "get_food_cart", {"addressId": address_id})
        cart, cash_method = _cart(data, None)
        if not cart.items:
            raise Conflict("swiggy_cart_empty", "Your Swiggy cart is empty.")
        if any(not line.in_stock for line in cart.items):
            raise Conflict("swiggy_cart_changed", "A dish is no longer available. Check your cart.")
        if cart.to_pay_paise != confirmed_to_pay_paise:
            raise Conflict(
                "swiggy_cart_changed",
                "The total changed. Check your cart and confirm again.",
                extra={"to_pay_paise": cart.to_pay_paise},
            )
        if cart.to_pay_paise > MAX_ORDER_PAISE:
            raise Unprocessable(
                "swiggy_over_limit",
                "Orders placed here can be up to Rs 1,000. Remove something or use the Swiggy app.",
            )
        if cash_method is None:
            raise Unprocessable(
                "swiggy_no_cash",
                "Cash on delivery is not available for this order. Finish it in the Swiggy app.",
            )
        try:
            placed = await self._tool(
                customer_id,
                "place_food_order",
                {"addressId": address_id, "paymentMethod": cash_method},
            )
        except SwiggyUnavailable as exc:
            # Swiggy does not de-duplicate orders and we don't know if this one went through.
            raise BadGateway(
                "swiggy_order_unknown",
                "We could not confirm the order with Swiggy. Check your Swiggy app before trying "
                "again, so you don't order twice.",
            ) from exc
        except SwiggyError as exc:
            raise _problem(exc) from exc
        order_id = _str(placed.get("orderId"))
        if order_id is None:
            raise BadGateway(
                "swiggy_order_unknown",
                "We could not confirm the order with Swiggy. Check your Swiggy app before trying "
                "again, so you don't order twice.",
            )
        return SwiggyOrderOut(
            order_id=order_id,
            status=_str(placed.get("status")) or "CONFIRMED",
            restaurant_name=_str(placed.get("restaurantName")) or cart.restaurant_name,
            total_paise=to_paise(placed.get("totalAmount")) or cart.to_pay_paise,
            eta=_str(placed.get("estimatedDelivery")),
            track_url=track_url(order_id),
        )

    async def track(self, customer_id: uuid.UUID, order_id: str) -> SwiggyTrackOut:
        data = await self._read(customer_id, "track_food_order", {"orderId": order_id})
        orders = [o for o in data.get("orders") or [] if isinstance(o, dict)]
        order = next((o for o in orders if str(o.get("orderId")) == order_id), None)
        if order is None:
            # Delivered or cancelled orders drop out of live tracking.
            return SwiggyTrackOut(
                order_id=order_id,
                status="NOT_ACTIVE",
                title=_str(data.get("statusMessage")),
                subtitle=None,
                eta=None,
                track_url=track_url(order_id),
            )
        return SwiggyTrackOut(
            order_id=order_id,
            status=_str(order.get("orderStatus")) or "UNKNOWN",
            title=_str(order.get("title")),
            subtitle=_str(order.get("subtitle")),
            eta=_str(order.get("etaText")),
            track_url=track_url(order_id),
        )


def _problem(exc: SwiggyError) -> AppError:
    if isinstance(exc, SwiggyAuthError):
        return Conflict("swiggy_not_connected", "Sign in to Swiggy to continue.")
    if isinstance(exc, SwiggyUnavailable):
        return BadGateway(detail="Swiggy is not answering. Try again in a moment.")
    if exc.retry_after is not None:
        return RateLimited(exc.retry_after, "swiggy_busy")
    return Unprocessable("swiggy_refused", exc.message)


def _cash_method(data: dict[str, Any]) -> str | None:
    """Swiggy's own name for cash on delivery on this cart, or None when it isn't offered."""
    methods = data.get("availablePaymentMethods")
    options = data.get("paymentOptions")
    if methods is None and options is None:
        return "Cash"  # Swiggy's order recipe: carts that list no methods take "Cash"
    names = [m for m in methods or [] if isinstance(m, str)]
    if isinstance(options, dict):
        for m in options.get("allMethods") or []:
            if isinstance(m, dict) and m.get("enabled") is not False:
                names += [
                    n for n in (m.get("groupName"), m.get("displayName")) if isinstance(n, str)
                ]
    return next((n for n in names if _CASH.search(n)), None)


def _category(title: str, cat: dict[str, Any]) -> SwiggyCategoryOut:
    items = []
    for item in cat.get("items") or []:
        if not isinstance(item, dict) or not _str(item.get("id")) or not _str(item.get("name")):
            continue
        stock = item.get("inStock")
        veg = item.get("isVeg")
        items.append(
            SwiggyDishOut(
                id=item["id"],
                name=item["name"],
                description=_str(item.get("description")),
                price_paise=to_paise(item.get("price")),
                in_stock=stock is None or bool(stock),
                is_veg=veg if isinstance(veg, bool) else None,
                customisable=bool(item.get("hasVariants") or item.get("hasAddons")),
                image_url=_str(item.get("imageUrl")),
            )
        )
    return SwiggyCategoryOut(title=title, items=items, more_on_swiggy=bool(cat.get("hasMoreItems")))


def _cart(data: dict[str, Any], restaurant_name: str | None) -> tuple[SwiggyCartOut, str | None]:
    """Our view of get_food_cart, plus Swiggy's own name for its cash method (if offered)."""
    inner = _dict(data.get("data"))
    restaurant = _dict(inner.get("restaurant"))
    pricing = _dict(inner.get("pricing"))
    lines = []
    for item in inner.get("items") or []:
        if not isinstance(item, dict) or not _str(item.get("menu_item_id")):
            continue
        lines.append(
            SwiggyCartLineOut(
                menu_item_id=item["menu_item_id"],
                name=_str(item.get("name")) or "Dish",
                quantity=int(item.get("quantity") or 0),
                total_paise=to_paise(item.get("final_price")) or to_paise(item.get("total")) or 0,
                in_stock=item.get("in_stock") is not False,
            )
        )
    cash = _cash_method(data)
    to_pay = to_paise(pricing.get("to_pay")) or 0
    cart = SwiggyCartOut(
        restaurant_id=_str(restaurant.get("id")),
        restaurant_name=_str(restaurant.get("name")) or restaurant_name,
        items=lines,
        item_total_paise=to_paise(pricing.get("item_total")) or 0,
        delivery_paise=to_paise(pricing.get("delivery_charge")) or 0,
        taxes_paise=to_paise(pricing.get("taxes_and_charges")) or 0,
        to_pay_paise=to_pay,
        cash_available=cash is not None,
        max_order_paise=MAX_ORDER_PAISE,
        can_order=bool(lines) and cash is not None and 0 < to_pay <= MAX_ORDER_PAISE,
    )
    return cart, cash
