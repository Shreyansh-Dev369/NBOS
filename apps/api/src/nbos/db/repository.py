"""Tenant-scoped repository base enforcing mandatory organization_id isolation."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Protocol

from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession


class TenantOwnedModel(Protocol):
    id: uuid.UUID
    organization_id: uuid.UUID


@dataclass(frozen=True)
class TenantContext:
    """Verified server-side tenant, membership, role, permission, and module context."""

    organization_id: uuid.UUID
    organization_slug: str
    organization_name: str
    user_id: uuid.UUID
    membership_id: uuid.UUID
    role_id: uuid.UUID
    role_slug: str
    permissions: frozenset[str]
    enabled_modules: frozenset[str]
    organization_timezone: str = "UTC"


class TenantScopedRepository[ModelT: TenantOwnedModel]:
    """Base repository ensuring every query and lookup filters by organization_id."""

    def __init__(self, session: AsyncSession, model: type[ModelT]) -> None:
        self.session = session
        self.model = model

    def scoped_select(self, tenant: TenantContext) -> Select[tuple[ModelT]]:
        return select(self.model).where(
            self.model.organization_id == tenant.organization_id  # type: ignore[arg-type]
        )

    async def get_by_id(
        self, tenant: TenantContext, record_id: uuid.UUID
    ) -> ModelT | None:
        stmt = self.scoped_select(tenant).where(
            self.model.id == record_id  # type: ignore[arg-type]
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()
