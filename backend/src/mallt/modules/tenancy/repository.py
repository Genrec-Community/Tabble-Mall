import uuid
from typing import Any

from sqlalchemy import Select, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from mallt.core.enums import ActiveStatus
from mallt.core.errors import Conflict
from mallt.core.rbac import Scope, ScopeType
from mallt.modules.tenancy.models import Mall, Organization, Store


class TenancyRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add_unique(self, obj: Organization | Mall | Store) -> None:
        """Insert, turning a unique-slug clash into a 409 without poisoning the transaction."""
        try:
            async with self.session.begin_nested():
                self.session.add(obj)
                await self.session.flush()
        except IntegrityError as exc:
            raise Conflict("slug_taken", "That slug is already in use.") from exc

    async def get_org(self, org_id: uuid.UUID) -> Organization | None:
        return await self.session.get(Organization, org_id)

    async def list_orgs(
        self, visible_ids: set[uuid.UUID] | None, after: uuid.UUID | None, limit: int
    ) -> list[Organization]:
        stmt = (
            select(Organization)
            .where(Organization.deleted_at.is_(None))
            .order_by(Organization.id)
            .limit(limit)
        )
        if visible_ids is not None:
            stmt = stmt.where(Organization.id.in_(visible_ids))
        if after is not None:
            stmt = stmt.where(Organization.id > after)
        return list((await self.session.execute(stmt)).scalars())

    async def get_mall(self, mall_id: uuid.UUID) -> Mall | None:
        return await self.session.get(Mall, mall_id)

    async def list_malls(self, org_id: uuid.UUID) -> list[Mall]:
        stmt = (
            select(Mall)
            .where(Mall.organization_id == org_id, Mall.deleted_at.is_(None))
            .order_by(Mall.id)
        )
        return list((await self.session.execute(stmt)).scalars())

    async def get_store(self, store_id: uuid.UUID) -> Store | None:
        return await self.session.get(Store, store_id)

    async def list_stores(self, mall_id: uuid.UUID) -> list[Store]:
        stmt = (
            select(Store)
            .where(Store.mall_id == mall_id, Store.deleted_at.is_(None))
            .order_by(Store.id)
        )
        return list((await self.session.execute(stmt)).scalars())

    async def public_mall(self, slug: str) -> tuple[Mall, list[Store]] | None:
        """An active mall of an active organization, with its active stores."""
        stmt = (
            select(Mall)
            .join(Organization, Organization.id == Mall.organization_id)
            .where(
                Mall.slug == slug,
                Mall.deleted_at.is_(None),
                Organization.deleted_at.is_(None),
                Mall.status == ActiveStatus.ACTIVE,
                Organization.status == ActiveStatus.ACTIVE,
            )
        )
        mall = (await self.session.execute(stmt)).scalar_one_or_none()
        if mall is None:
            return None
        stores = (
            select(Store)
            .where(
                Store.mall_id == mall.id,
                Store.status == ActiveStatus.ACTIVE,
                Store.deleted_at.is_(None),
            )
            .order_by(Store.name, Store.id)
        )
        return mall, list((await self.session.execute(stores)).scalars())

    async def mall_slugs(self, mall_ids: list[uuid.UUID]) -> dict[uuid.UUID, str]:
        if not mall_ids:
            return {}
        stmt = select(Mall.id, Mall.slug).where(Mall.id.in_(mall_ids), Mall.deleted_at.is_(None))
        return {row.id: row.slug for row in (await self.session.execute(stmt)).all()}

    async def stores_by_ids(self, store_ids: list[uuid.UUID]) -> dict[uuid.UUID, Store]:
        if not store_ids:
            return {}
        stmt = select(Store).where(Store.id.in_(store_ids))
        return {s.id: s for s in (await self.session.execute(stmt)).scalars()}

    async def everything(self) -> tuple[list[Organization], list[Mall], list[Store]]:
        """Every organization, mall and store, for the platform owner's dashboard."""
        orgs = (
            select(Organization)
            .where(Organization.deleted_at.is_(None))
            .order_by(Organization.name, Organization.id)
        )
        malls = select(Mall).where(Mall.deleted_at.is_(None)).order_by(Mall.name, Mall.id)
        stores = select(Store).where(Store.deleted_at.is_(None)).order_by(Store.name, Store.id)
        return (
            list((await self.session.execute(orgs)).scalars()),
            list((await self.session.execute(malls)).scalars()),
            list((await self.session.execute(stores)).scalars()),
        )

    async def lock_beneath(self, scope: Scope) -> list[Organization | Mall | Store]:
        """The scope's own row and every live mall and store under it, locked until commit. New
        orders reference the store row, so they wait for this too."""
        ids = {
            ScopeType.ORGANIZATION: (scope.organization_id, "organization_id", "organization_id"),
            ScopeType.MALL: (scope.mall_id, "id", "mall_id"),
            ScopeType.STORE: (scope.store_id, None, "id"),
        }
        value, on_mall, on_store = ids[scope.type]

        async def lock(stmt: Select[Any]) -> Any:
            fresh = {"populate_existing": True}
            result = await self.session.execute(stmt.with_for_update(), execution_options=fresh)
            return result.scalars()

        rows: list[Organization | Mall | Store] = []
        if scope.type == ScopeType.ORGANIZATION:
            org = select(Organization).where(
                Organization.id == value, Organization.deleted_at.is_(None)
            )
            rows += await lock(org)
        if on_mall:
            malls = select(Mall).where(getattr(Mall, on_mall) == value, Mall.deleted_at.is_(None))
            rows += await lock(malls)
        stores = select(Store).where(getattr(Store, on_store) == value, Store.deleted_at.is_(None))
        rows += await lock(stores)
        return rows

    async def malls_by_ids(self, mall_ids: list[uuid.UUID]) -> dict[uuid.UUID, Mall]:
        if not mall_ids:
            return {}
        stmt = select(Mall).where(Mall.id.in_(mall_ids))
        return {m.id: m for m in (await self.session.execute(stmt)).scalars()}
