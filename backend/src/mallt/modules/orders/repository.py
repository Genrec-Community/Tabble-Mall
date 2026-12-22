import uuid
from datetime import UTC, date, datetime

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from mallt.core.rbac import Scope, ScopeType
from mallt.modules.orders.enums import CustomerOrderStatus, StoreOrderStatus
from mallt.modules.orders.models import (
    Cart,
    CartLine,
    CustomerOrder,
    GroupOrder,
    OrderCounter,
    OrderEvent,
    Review,
    StoreOrder,
    StoreOrderLine,
)
from mallt.modules.orders.state import OPEN_STATES

_ORDER_LOAD = (selectinload(StoreOrder.lines),)


class OrdersRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def count_open(self, scope: Scope) -> int:
        """Orders at this scope or beneath it that are not finished yet."""
        column, value = {
            ScopeType.ORGANIZATION: (StoreOrder.organization_id, scope.organization_id),
            ScopeType.MALL: (StoreOrder.mall_id, scope.mall_id),
            ScopeType.STORE: (StoreOrder.store_id, scope.store_id),
        }[scope.type]
        unfinished = [StoreOrderStatus.PENDING_PAYMENT, *OPEN_STATES]
        stmt = select(func.count()).where(column == value, StoreOrder.status.in_(unfinished))
        return int((await self.session.execute(stmt)).scalar_one())

    # ---- cart ----

    async def get_cart(self, customer_id: uuid.UUID, mall_id: uuid.UUID) -> Cart | None:
        stmt = (
            select(Cart)
            .where(Cart.customer_id == customer_id, Cart.mall_id == mall_id)
            .options(selectinload(Cart.lines))
            .execution_options(populate_existing=True)
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def cart_for_update(self, customer_id: uuid.UUID, mall_id: uuid.UUID) -> Cart | None:
        """The cart, locked so two simultaneous checkouts cannot both consume it."""
        stmt = (
            select(Cart)
            .where(Cart.customer_id == customer_id, Cart.mall_id == mall_id)
            .options(selectinload(Cart.lines))
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def create_cart(self, cart: Cart) -> Cart:
        stmt = (
            insert(Cart)
            .values(
                id=cart.id,
                customer_id=cart.customer_id,
                organization_id=cart.organization_id,
                mall_id=cart.mall_id,
            )
            .on_conflict_do_nothing(constraint="uq_carts_customer_id_mall")
        )
        await self.session.execute(stmt)
        found = await self.get_cart(cart.customer_id, cart.mall_id)
        if found is None:  # pragma: no cover - the row was just inserted
            raise RuntimeError("cart vanished")
        return found

    async def get_line(self, customer_id: uuid.UUID, line_id: uuid.UUID) -> CartLine | None:
        stmt = (
            select(CartLine)
            .join(Cart, Cart.id == CartLine.cart_id)
            .where(CartLine.id == line_id, Cart.customer_id == customer_id)
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    # ---- orders ----

    async def next_order_no(self, store_id: uuid.UUID, day: date) -> int:
        stmt = (
            insert(OrderCounter)
            .values(store_id=store_id, day=day, last_no=1)
            .on_conflict_do_update(
                index_elements=[OrderCounter.store_id, OrderCounter.day],
                set_={"last_no": OrderCounter.last_no + 1},
            )
            .returning(OrderCounter.last_no)
        )
        return int((await self.session.execute(stmt)).scalar_one())

    async def open_pickup_codes(self, store_id: uuid.UUID) -> set[str]:
        stmt = select(StoreOrder.pickup_code).where(
            StoreOrder.store_id == store_id,
            StoreOrder.status.in_(OPEN_STATES | {StoreOrderStatus.PENDING_PAYMENT}),
        )
        return set((await self.session.execute(stmt)).scalars())

    async def find_by_idempotency(self, customer_id: uuid.UUID, key: str) -> CustomerOrder | None:
        stmt = select(CustomerOrder).where(
            CustomerOrder.customer_id == customer_id, CustomerOrder.idempotency_key == key
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def customer_order(
        self, customer_id: uuid.UUID, order_id: uuid.UUID
    ) -> CustomerOrder | None:
        stmt = (
            select(CustomerOrder)
            .where(CustomerOrder.id == order_id, CustomerOrder.customer_id == customer_id)
            .options(selectinload(CustomerOrder.store_orders).selectinload(StoreOrder.lines))
            .execution_options(populate_existing=True)
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    # ---- reviews ----

    async def review(self, review_id: uuid.UUID) -> Review | None:
        return await self.session.get(Review, review_id)

    async def review_for(self, store_order_id: uuid.UUID) -> Review | None:
        stmt = select(Review).where(Review.store_order_id == store_order_id)
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def reviews_for(self, store_order_ids: list[uuid.UUID]) -> list[Review]:
        if not store_order_ids:
            return []
        stmt = select(Review).where(Review.store_order_id.in_(store_order_ids))
        return list((await self.session.execute(stmt)).scalars())

    async def store_reviews(
        self,
        store_id: uuid.UUID,
        *,
        before: uuid.UUID | None,
        limit: int,
        with_text: bool = False,
    ) -> list[Review]:
        stmt = select(Review).where(Review.store_id == store_id)
        if with_text:
            stmt = stmt.where(Review.comment.is_not(None))
        if before is not None:
            stmt = stmt.where(Review.id < before)
        stmt = stmt.order_by(Review.id.desc()).limit(limit)
        return list((await self.session.execute(stmt)).scalars())

    async def store_orders_by_ids(self, ids: list[uuid.UUID]) -> dict[uuid.UUID, StoreOrder]:
        if not ids:
            return {}
        stmt = select(StoreOrder).where(StoreOrder.id.in_(ids)).options(*_ORDER_LOAD)
        return {o.id: o for o in (await self.session.execute(stmt)).scalars()}

    async def store_ratings(self, mall_id: uuid.UUID) -> dict[uuid.UUID, tuple[float, int]]:
        stmt = (
            select(Review.store_id, func.avg(Review.rating), func.count())
            .where(Review.mall_id == mall_id)
            .group_by(Review.store_id)
        )
        return {sid: (float(a), int(n)) for sid, a, n in (await self.session.execute(stmt)).all()}

    async def product_ratings(self, mall_id: uuid.UUID) -> dict[uuid.UUID, tuple[float, int]]:
        """Each dish's average stars: a store order's rating counts for every dish in it."""
        stmt = (
            select(
                StoreOrderLine.product_id,
                func.avg(Review.rating),
                func.count(func.distinct(Review.id)),
            )
            .join(StoreOrderLine, StoreOrderLine.store_order_id == Review.store_order_id)
            .where(Review.mall_id == mall_id, StoreOrderLine.product_id.is_not(None))
            .group_by(StoreOrderLine.product_id)
        )
        return {
            pid: (float(a), int(n)) for pid, a, n in (await self.session.execute(stmt)).all() if pid
        }

    # ---- group orders ----

    async def group(self, group_id: uuid.UUID) -> GroupOrder | None:
        return await self.session.get(GroupOrder, group_id)

    async def group_by_token(self, token: str) -> GroupOrder | None:
        stmt = select(GroupOrder).where(GroupOrder.token == token)
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def group_carts(self, group_id: uuid.UUID) -> list[Cart]:
        stmt = (
            select(Cart)
            .where(Cart.group_order_id == group_id)
            .options(selectinload(Cart.lines))
            .order_by(Cart.created_at)
        )
        return list((await self.session.execute(stmt)).scalars())

    async def group_paid(self, group_id: uuid.UUID) -> dict[uuid.UUID, int]:
        """What each member already paid in this group's orders."""
        stmt = (
            select(CustomerOrder.customer_id, func.sum(CustomerOrder.total_paise))
            .where(
                CustomerOrder.group_order_id == group_id,
                CustomerOrder.status == CustomerOrderStatus.PAID,
            )
            .group_by(CustomerOrder.customer_id)
        )
        return {cid: int(n) for cid, n in (await self.session.execute(stmt)).all()}

    async def offer_uses(
        self, customer_id: uuid.UUID, offer_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, int]:
        """How many live or completed orders of this customer used each offer."""
        if not offer_ids:
            return {}
        counted = [
            StoreOrderStatus.PENDING_PAYMENT,
            StoreOrderStatus.PAID,
            StoreOrderStatus.ACCEPTED,
            StoreOrderStatus.PREPARING,
            StoreOrderStatus.READY,
            StoreOrderStatus.PICKED_UP,
        ]
        stmt = (
            select(StoreOrder.offer_id, func.count())
            .where(
                StoreOrder.customer_id == customer_id,
                StoreOrder.offer_id.in_(offer_ids),
                StoreOrder.status.in_(counted),
            )
            .group_by(StoreOrder.offer_id)
        )
        return {oid: int(n) for oid, n in (await self.session.execute(stmt)).all() if oid}

    async def popular_products(
        self, mall_id: uuid.UUID, since: datetime, limit: int
    ) -> list[tuple[uuid.UUID, int]]:
        """Products by how many were paid for in a mall since ``since``, most first."""
        paid = [
            StoreOrderStatus.PAID,
            StoreOrderStatus.ACCEPTED,
            StoreOrderStatus.PREPARING,
            StoreOrderStatus.READY,
            StoreOrderStatus.PICKED_UP,
        ]
        total = func.sum(StoreOrderLine.quantity)
        stmt = (
            select(StoreOrderLine.product_id, total)
            .join(StoreOrder, StoreOrder.id == StoreOrderLine.store_order_id)
            .where(
                StoreOrder.mall_id == mall_id,
                StoreOrder.status.in_(paid),
                StoreOrder.created_at >= since,
                StoreOrderLine.product_id.is_not(None),
            )
            .group_by(StoreOrderLine.product_id)
            .order_by(total.desc(), StoreOrderLine.product_id)
            .limit(limit)
        )
        return [(pid, int(n)) for pid, n in (await self.session.execute(stmt)).all() if pid]

    async def customer_order_for_update(self, order_id: uuid.UUID) -> CustomerOrder | None:
        stmt = (
            select(CustomerOrder)
            .where(CustomerOrder.id == order_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def store_orders_of(
        self, customer_order_id: uuid.UUID, *, lock: bool = False
    ) -> list[StoreOrder]:
        stmt = (
            select(StoreOrder)
            .where(StoreOrder.customer_order_id == customer_order_id)
            .options(*_ORDER_LOAD)
            .order_by(StoreOrder.id)
            .execution_options(populate_existing=True)
        )
        if lock:
            stmt = stmt.with_for_update(of=StoreOrder)
        return list((await self.session.execute(stmt)).scalars())

    async def unpaid_overdue(self, limit: int) -> list[CustomerOrder]:
        stmt = (
            select(CustomerOrder)
            .where(
                CustomerOrder.status == CustomerOrderStatus.PLACED,
                CustomerOrder.pay_by < datetime.now(UTC),
            )
            .order_by(CustomerOrder.pay_by)
            .limit(limit)
            .with_for_update(skip_locked=True)
            .execution_options(populate_existing=True)
        )
        return list((await self.session.execute(stmt)).scalars())

    async def customer_orders(
        self, customer_id: uuid.UUID, before: uuid.UUID | None, limit: int
    ) -> list[CustomerOrder]:
        stmt = (
            select(CustomerOrder)
            .where(CustomerOrder.customer_id == customer_id)
            .options(selectinload(CustomerOrder.store_orders).selectinload(StoreOrder.lines))
            .order_by(CustomerOrder.id.desc())
            .limit(limit)
        )
        if before is not None:
            stmt = stmt.where(CustomerOrder.id < before)
        return list((await self.session.execute(stmt)).scalars())

    async def store_order(self, order_id: uuid.UUID, *, lock: bool = False) -> StoreOrder | None:
        stmt = (
            select(StoreOrder)
            .where(StoreOrder.id == order_id)
            .options(*_ORDER_LOAD)
            .execution_options(populate_existing=True)
        )
        if lock:
            stmt = stmt.with_for_update(of=StoreOrder)
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def list_store_orders(
        self,
        *,
        store_id: uuid.UUID | None = None,
        mall_id: uuid.UUID | None = None,
        organization_id: uuid.UUID | None = None,
        open_only: bool | None,
        before: uuid.UUID | None,
        limit: int,
    ) -> list[StoreOrder]:
        stmt = (
            select(StoreOrder)
            .options(*_ORDER_LOAD)
            .order_by(StoreOrder.id.desc())
            .limit(limit)
            .execution_options(populate_existing=True)
        )
        if store_id is not None:
            stmt = stmt.where(StoreOrder.store_id == store_id)
        if mall_id is not None:
            stmt = stmt.where(StoreOrder.mall_id == mall_id)
        if organization_id is not None:
            stmt = stmt.where(StoreOrder.organization_id == organization_id)
        # Staff never see an order that was not paid for: not while the customer is paying, and
        # not after the checkout was given up.
        unpaid = {StoreOrderStatus.PENDING_PAYMENT, StoreOrderStatus.PAYMENT_FAILED}
        if open_only is True:
            stmt = stmt.where(StoreOrder.status.in_(OPEN_STATES))
        elif open_only is False:
            stmt = stmt.where(StoreOrder.status.not_in(OPEN_STATES | unpaid))
        else:
            stmt = stmt.where(StoreOrder.status.not_in(unpaid))
        if before is not None:
            stmt = stmt.where(StoreOrder.id < before)
        return list((await self.session.execute(stmt)).scalars())

    async def events_for(self, order_ids: list[uuid.UUID]) -> dict[uuid.UUID, list[OrderEvent]]:
        if not order_ids:
            return {}
        stmt = (
            select(OrderEvent)
            .where(OrderEvent.store_order_id.in_(order_ids))
            .order_by(OrderEvent.created_at, OrderEvent.id)
        )
        out: dict[uuid.UUID, list[OrderEvent]] = {}
        for event in (await self.session.execute(stmt)).scalars():
            out.setdefault(event.store_order_id, []).append(event)
        return out

    async def expired_unaccepted(self, limit: int) -> list[StoreOrder]:
        stmt = (
            select(StoreOrder)
            .where(
                StoreOrder.status == StoreOrderStatus.PAID, StoreOrder.accept_by < datetime.now(UTC)
            )
            .options(*_ORDER_LOAD)
            .order_by(StoreOrder.accept_by)
            .limit(limit)
            .with_for_update(skip_locked=True, of=StoreOrder)
            .execution_options(populate_existing=True)
        )
        return list((await self.session.execute(stmt)).scalars())

    async def add(self, *objs: object) -> None:
        self.session.add_all(objs)
        await self.session.flush()

    # ---- reports ----

    async def sales_orders(
        self,
        *,
        store_id: uuid.UUID | None = None,
        mall_id: uuid.UUID | None = None,
        start: date,
        end: date,
    ) -> list[StoreOrder]:
        """Store orders of the given store-local days that were paid for (any later state)."""
        stmt = (
            select(StoreOrder)
            .options(*_ORDER_LOAD)
            .where(
                StoreOrder.order_date >= start,
                StoreOrder.order_date <= end,
                StoreOrder.status.not_in(
                    (StoreOrderStatus.PENDING_PAYMENT, StoreOrderStatus.PAYMENT_FAILED)
                ),
            )
            .order_by(StoreOrder.order_date, StoreOrder.order_no, StoreOrder.id)
        )
        if store_id is not None:
            stmt = stmt.where(StoreOrder.store_id == store_id)
        if mall_id is not None:
            stmt = stmt.where(StoreOrder.mall_id == mall_id)
        return list((await self.session.execute(stmt)).scalars())
