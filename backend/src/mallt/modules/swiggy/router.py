from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response, status

from mallt.core.db import SessionDep
from mallt.modules.iam.deps import CustomerId, KvDep, SettingsDep
from mallt.modules.swiggy.schemas import (
    SwiggyAddressesOut,
    SwiggyCallbackIn,
    SwiggyCallbackOut,
    SwiggyCartIn,
    SwiggyCartOut,
    SwiggyConnectIn,
    SwiggyConnectOut,
    SwiggyMenuOut,
    SwiggyOrderIn,
    SwiggyOrderOut,
    SwiggyRestaurantsOut,
    SwiggyStatusOut,
    SwiggyTrackOut,
)
from mallt.modules.swiggy.service import SwiggyService

router = APIRouter(prefix="/api/v1/swiggy", tags=["swiggy"])


def _svc(session: SessionDep, kv: KvDep, settings: SettingsDep, request: Request) -> SwiggyService:
    return SwiggyService(session, kv, request.app.state.swiggy, settings)


Svc = Annotated[SwiggyService, Depends(_svc, scope="function")]
AddressId = Annotated[str, Query(min_length=1, max_length=100)]


@router.get("/status")
async def get_status(customer_id: CustomerId, svc: Svc) -> SwiggyStatusOut:
    return SwiggyStatusOut(connected=await svc.status(customer_id))


@router.post("/connect")
async def connect(body: SwiggyConnectIn, customer_id: CustomerId, svc: Svc) -> SwiggyConnectOut:
    """Start Swiggy sign-in: the browser goes to the returned address."""
    return SwiggyConnectOut(authorize_url=await svc.connect(customer_id, body.return_to))


@router.post("/callback")
async def callback(body: SwiggyCallbackIn, customer_id: CustomerId, svc: Svc) -> SwiggyCallbackOut:
    return SwiggyCallbackOut(return_to=await svc.callback(customer_id, body.code, body.state))


@router.post("/disconnect", status_code=status.HTTP_204_NO_CONTENT)
async def disconnect(customer_id: CustomerId, svc: Svc) -> Response:
    await svc.disconnect(customer_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/addresses")
async def addresses(customer_id: CustomerId, svc: Svc) -> SwiggyAddressesOut:
    return await svc.addresses(customer_id)


@router.get("/restaurants")
async def restaurants(
    customer_id: CustomerId,
    svc: Svc,
    address_id: AddressId,
    query: Annotated[str, Query(min_length=1, max_length=80)],
) -> SwiggyRestaurantsOut:
    return await svc.restaurants(customer_id, address_id, query)


@router.get("/restaurants/{restaurant_id}/menu")
async def menu(
    restaurant_id: str,
    customer_id: CustomerId,
    svc: Svc,
    address_id: AddressId,
    page: Annotated[int, Query(ge=1, le=50)] = 1,
) -> SwiggyMenuOut:
    return await svc.menu(customer_id, address_id, restaurant_id, page)


@router.get("/cart")
async def get_cart(customer_id: CustomerId, svc: Svc, address_id: AddressId) -> SwiggyCartOut:
    return await svc.cart(customer_id, address_id)


@router.put("/cart")
async def set_cart(body: SwiggyCartIn, customer_id: CustomerId, svc: Svc) -> SwiggyCartOut:
    return await svc.set_cart(customer_id, body)


@router.post("/orders", status_code=status.HTTP_201_CREATED)
async def place_order(body: SwiggyOrderIn, customer_id: CustomerId, svc: Svc) -> SwiggyOrderOut:
    """Places a real Swiggy order, cash on delivery, for the total the customer confirmed."""
    return await svc.place_order(customer_id, body.address_id, body.confirmed_to_pay_paise)


@router.get("/orders/{order_id}")
async def track(order_id: str, customer_id: CustomerId, svc: Svc) -> SwiggyTrackOut:
    return await svc.track(customer_id, order_id)
