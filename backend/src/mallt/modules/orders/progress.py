"""Is anything still being ordered or cooked somewhere? Asked before a tenant is deleted."""

from sqlalchemy.ext.asyncio import AsyncSession

from mallt.core.rbac import Scope
from mallt.modules.orders.repository import OrdersRepository


class OrdersInProgress:
    def __init__(self, session: AsyncSession) -> None:
        self.repo = OrdersRepository(session)

    async def count(self, scope: Scope) -> int:
        """Store orders at ``scope`` or beneath it that are unpaid, cooking or not collected."""
        return await self.repo.count_open(scope)
