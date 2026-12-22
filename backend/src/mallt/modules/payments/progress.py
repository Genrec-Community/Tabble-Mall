"""Is any money still on its way? Asked before a tenant is deleted."""

from sqlalchemy.ext.asyncio import AsyncSession

from mallt.core.rbac import Scope
from mallt.modules.payments.repository import PaymentsRepository


class MoneyInProgress:
    def __init__(self, session: AsyncSession) -> None:
        self.repo = PaymentsRepository(session)

    async def count(self, scope: Scope) -> int:
        """Transfers and refunds at ``scope`` or beneath it that are waiting or have failed."""
        return await self.repo.count_unfinished(scope)
