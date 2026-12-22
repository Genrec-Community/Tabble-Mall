"""Password confirmation for permanent deletes.

Being signed in is not enough to delete something: a counter PC is often left signed in. The person
types their password again, gets a token that lasts two minutes and works once, and the delete
request carries it (header ``X-Confirm-Token``). The service that deletes consumes the token.
"""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from mallt.core.errors import BadRequest, Forbidden, Unauthorized
from mallt.core.kv import KV
from mallt.core.ratelimit import hit
from mallt.core.security import hash_opaque, new_opaque_token, verify_password
from mallt.modules.iam.authz import Principal
from mallt.modules.iam.repository import IamRepository

CONFIRM_TTL_S = 120
CONFIRM_LIMIT = 10
CONFIRM_WINDOW_S = 900


def _key(staff_id: uuid.UUID, token: str) -> str:
    return f"confirm:{staff_id}:{hash_opaque(token)}"


class StepUpService:
    def __init__(self, session: AsyncSession, kv: KV) -> None:
        self.repo = IamRepository(session)
        self.kv = kv

    async def confirm(self, principal: Principal, password: str) -> str:
        """Check the signed-in person's password and return a one-time token."""
        await hit(self.kv, f"confirm:{principal.staff_id}", CONFIRM_LIMIT, CONFIRM_WINDOW_S)
        staff = await self.repo.get_staff(principal.staff_id)
        if staff is None:
            raise Unauthorized("invalid_token", "Invalid or expired access token.")
        if not verify_password(staff.password_hash, password):
            # 400, not 401: the session is fine, so the browser must not try to refresh it.
            raise BadRequest("wrong_password", "That password is not right.")
        token, _ = new_opaque_token()
        await self.kv.set(_key(principal.staff_id, token), "1", CONFIRM_TTL_S)
        return token

    async def consume(self, principal: Principal, token: str | None) -> None:
        """Refuse unless ``token`` is this person's own, still fresh and not used before."""
        if token:
            key = _key(principal.staff_id, token)
            if await self.kv.get(key) is not None:
                # The counter is atomic, so of two requests racing with one token only one wins.
                uses, _ = await self.kv.incr_window(f"used:{key}", CONFIRM_TTL_S * 2)
                await self.kv.delete(key)
                if uses == 1:
                    return
        raise Forbidden("password_required", "Type your password to confirm this delete.")
