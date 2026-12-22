"""Deleting an organization, mall or store. Platform admins only, each time with their password.

Nothing is erased: orders, invoices and the ledger must outlive the tenant, so the rows are marked
deleted and disappear from every page and API. The addresses (slugs) become free to use again, and
the people who worked there lose those roles.
"""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from mallt.core.enums import ActorType
from mallt.core.errors import Conflict
from mallt.core.kv import KV
from mallt.core.rbac import P, Scope
from mallt.modules.audit.service import Actor, AuditService
from mallt.modules.iam.authz import AuthzService, Principal
from mallt.modules.iam.stepup import StepUpService
from mallt.modules.iam.users import IamUsers
from mallt.modules.orders.progress import OrdersInProgress
from mallt.modules.payments.progress import MoneyInProgress
from mallt.modules.tenancy.service import TenancyService


class DeletionService:
    def __init__(self, session: AsyncSession, kv: KV) -> None:
        self.authz = AuthzService(session, kv)
        self.audit = AuditService(session)
        self.stepup = StepUpService(session, kv)
        self.users = IamUsers(session)
        self.tenancy = TenancyService(session, kv)
        self.orders = OrdersInProgress(session)
        self.money = MoneyInProgress(session)

    async def delete_org(
        self, principal: Principal, org_id: uuid.UUID, confirm: str | None
    ) -> None:
        await self._delete(principal, await self.tenancy.scope_for_org(org_id), org_id, confirm)

    async def delete_mall(
        self, principal: Principal, mall_id: uuid.UUID, confirm: str | None
    ) -> None:
        await self._delete(principal, await self.tenancy.scope_for_mall(mall_id), mall_id, confirm)

    async def delete_store(
        self, principal: Principal, store_id: uuid.UUID, confirm: str | None
    ) -> None:
        scope = await self.tenancy.scope_for_store(store_id)
        await self._delete(principal, scope, store_id, confirm)

    async def _delete(
        self, principal: Principal, scope: Scope, target_id: uuid.UUID, confirm: str | None
    ) -> None:
        self.authz.require_visible(principal, scope)  # unseen tenants: 404
        self.authz.require(principal, P.PLATFORM_ORG_MANAGE, Scope.platform())
        # Locked first: a checkout already under way finishes and is then counted below.
        await self.tenancy.lock_beneath(scope)
        if waiting := await self.orders.count(scope):
            raise Conflict(
                "orders_in_progress",
                f"{waiting} order{'s are' if waiting > 1 else ' is'} still open here."
                " Finish or cancel them first.",
            )
        if moving := await self.money.count(scope):
            raise Conflict(
                "money_in_progress",
                f"{moving} payment{'s are' if moving > 1 else ' is'} still being sent or refunded."
                " Check Payments, then try again.",
            )
        # Last, so a refusal above does not use up the confirmation.
        await self.stepup.consume(principal, confirm)
        before = await self.tenancy.mark_deleted(scope)
        for staff_id in await self.users.remove_roles_at(scope):
            await self.authz.invalidate(staff_id)
        await self.audit.record(
            actor=Actor(ActorType.STAFF, principal.staff_id),
            action=f"{'org' if scope.type == 'organization' else scope.type.value}.deleted",
            target_type=scope.type.value,
            target_id=target_id,
            scope=scope,
            before=before,
            after=None,
        )
