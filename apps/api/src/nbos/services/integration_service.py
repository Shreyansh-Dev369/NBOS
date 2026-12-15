"""Honest external integration & MCP readiness service."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.db.models import IntegrationConfig
from nbos.db.repository import TenantContext


async def list_integrations(
    session: AsyncSession, *, tenant: TenantContext
) -> list[IntegrationConfig]:
    stmt = (
        select(IntegrationConfig)
        .where(IntegrationConfig.organization_id == tenant.organization_id)
        .order_by(IntegrationConfig.provider_code.asc())
    )
    return list((await session.execute(stmt)).scalars().all())
