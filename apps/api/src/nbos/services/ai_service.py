"""Tenant-isolated AI knowledge registration & execution audit foundation."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.ai.registry import ProviderStatus, inspect_provider_status
from nbos.core.config import Settings
from nbos.core.errors import ValidationError
from nbos.db.models import AIExecutionRecord, AIKnowledgeSource
from nbos.db.repository import TenantContext
from nbos.domain.permissions import VALID_PERMISSION_CODES
from nbos.schemas.ai import AIKnowledgeSourceCreate
from nbos.services.audit_service import record_audit_event


def get_ai_status(settings: Settings) -> ProviderStatus:
    return inspect_provider_status(settings)


async def register_knowledge_source(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: AIKnowledgeSourceCreate,
    ip_address: str,
) -> AIKnowledgeSource:
    if payload.required_permission not in VALID_PERMISSION_CODES:
        raise ValidationError(
            f"Unknown permission '{payload.required_permission}' for knowledge source."
        )

    source = AIKnowledgeSource(
        organization_id=tenant.organization_id,
        title=payload.title.strip(),
        source_type=payload.source_type.strip(),
        status="registered",
        required_permission=payload.required_permission,
        chunk_count=0,
        created_by_user_id=tenant.user_id,
        metadata_json=payload.metadata_json,
    )
    session.add(source)
    await session.flush()

    await record_audit_event(
        session,
        action="ai.knowledge.register",
        entity_type="ai_knowledge_source",
        entity_id=str(source.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"title": source.title, "required_permission": source.required_permission},
    )
    await session.commit()
    await session.refresh(source)
    return source


async def list_knowledge_sources(
    session: AsyncSession, *, tenant: TenantContext
) -> list[AIKnowledgeSource]:
    stmt = (
        select(AIKnowledgeSource)
        .where(AIKnowledgeSource.organization_id == tenant.organization_id)
        .order_by(AIKnowledgeSource.created_at.desc())
    )
    rows = (await session.execute(stmt)).scalars().all()
    return [s for s in rows if s.required_permission in tenant.permissions]


async def list_ai_executions(
    session: AsyncSession, *, tenant: TenantContext, limit: int = 50
) -> list[AIExecutionRecord]:
    stmt = (
        select(AIExecutionRecord)
        .where(AIExecutionRecord.organization_id == tenant.organization_id)
        .order_by(AIExecutionRecord.created_at.desc())
        .limit(limit)
    )
    return list((await session.execute(stmt)).scalars().all())
