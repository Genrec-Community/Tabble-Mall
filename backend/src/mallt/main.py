import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.routing import APIRoute
from sqlalchemy.ext.asyncio import async_sessionmaker

from mallt.core.bus import make_bus
from mallt.core.config import Settings, get_settings
from mallt.core.db import make_engine
from mallt.core.errors import install_error_handlers
from mallt.core.kv import KV, make_kv
from mallt.core.logging import RequestIdMiddleware, configure_logging
from mallt.core.storage import Storage
from mallt.modules.audit.router import router as audit_router
from mallt.modules.catalog.router import public_router as catalog_public_router
from mallt.modules.catalog.router import router as catalog_router
from mallt.modules.health.router import router as health_router
from mallt.modules.iam.customer_router import customer_router
from mallt.modules.iam.google import make_google_verifier
from mallt.modules.iam.router import staff_router
from mallt.modules.iam.sms import make_sms_sender
from mallt.modules.notify.router import router as notify_router
from mallt.modules.notify.service import Channels
from mallt.modules.notify.whatsapp import make_whatsapp
from mallt.modules.offers.router import public_router as offers_public_router
from mallt.modules.offers.router import router as offers_router
from mallt.modules.orders.cart_router import router as cart_router
from mallt.modules.orders.router import customer_router as orders_customer_router
from mallt.modules.orders.router import public_router as orders_public_router
from mallt.modules.orders.router import store_router as orders_store_router
from mallt.modules.orders.service import sweep_loop
from mallt.modules.orders.ws import serve_orders
from mallt.modules.payments.provider import FakePaymentProvider, PaymentProvider
from mallt.modules.payments.router import router as payments_router
from mallt.modules.payments.zoho import ZohoPaymentProvider
from mallt.modules.platform.router import admin_router as owner_router
from mallt.modules.platform.router import public_router as features_router
from mallt.modules.printing.router import router as printing_router
from mallt.modules.printing.ws import serve_agent
from mallt.modules.staff.router import router as staff_mgmt_router
from mallt.modules.swiggy.client import SwiggyClient
from mallt.modules.swiggy.router import router as swiggy_router
from mallt.modules.tenancy.router import routers as tenancy_routers


def _operation_id(route: APIRoute) -> str:
    tag = route.tags[0] if route.tags else "default"
    return f"{tag}_{route.name}"


def make_payment_provider(settings: Settings, kv: KV) -> PaymentProvider:
    if settings.payments_provider == "zoho":
        return ZohoPaymentProvider(
            account_id=settings.zoho_account_id,
            client_id=settings.zoho_client_id,
            client_secret=settings.zoho_client_secret,
            refresh_token=settings.zoho_refresh_token,
            api_key=settings.zoho_api_key,
            kv=kv,
            sandbox=settings.zoho_sandbox,
        )
    return FakePaymentProvider()


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    if settings.env != "test":
        configure_logging()
    engine = make_engine(settings.database_url)
    kv = make_kv(settings, engine)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        sweeper = None
        if settings.env != "test":
            sweeper = asyncio.create_task(sweep_loop(app))
        yield
        if sweeper is not None:
            sweeper.cancel()
            await asyncio.gather(sweeper, return_exceptions=True)
        await kv.aclose()
        await app.state.bus.aclose()
        await engine.dispose()

    app = FastAPI(
        lifespan=lifespan,
        title="MallT API",
        version="0.1.0",
        generate_unique_id_function=_operation_id,
    )
    app.state.settings = settings
    app.state.engine = engine
    app.state.kv = kv
    app.state.storage = Storage(settings)
    app.state.bus = make_bus(settings, engine)
    app.state.payments = make_payment_provider(settings, kv)
    app.state.sms = make_sms_sender(settings)
    app.state.google = make_google_verifier(settings)
    app.state.notify = Channels(settings, make_whatsapp(settings))
    app.state.swiggy = SwiggyClient(
        settings.swiggy_mcp_url, client_name=settings.swiggy_client_name
    )
    app.state.session_factory = async_sessionmaker(engine, expire_on_commit=False)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_middleware(RequestIdMiddleware)
    install_error_handlers(app)
    app.include_router(health_router)
    app.include_router(staff_router)
    app.include_router(customer_router)
    for router in tenancy_routers:
        app.include_router(router)
    app.include_router(staff_mgmt_router)
    app.include_router(catalog_router)
    app.include_router(catalog_public_router)
    app.include_router(cart_router)
    app.include_router(offers_router)
    app.include_router(offers_public_router)
    app.include_router(notify_router)
    app.include_router(printing_router)
    app.include_router(orders_customer_router)
    app.include_router(orders_public_router)
    app.include_router(orders_store_router)
    app.include_router(audit_router)
    app.include_router(payments_router)
    app.include_router(features_router)
    app.include_router(owner_router)
    app.include_router(swiggy_router)

    @app.websocket("/ws/print-agent")
    async def print_agent_socket(websocket: WebSocket) -> None:
        await serve_agent(websocket, app)

    @app.websocket("/ws/orders")
    async def orders_socket(websocket: WebSocket) -> None:
        await serve_orders(websocket, app)

    return app
