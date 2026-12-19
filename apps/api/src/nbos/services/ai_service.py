"""Tenant-isolated AI knowledge registration, listing, and execution audit service."""

from __future__ import annotations

import hashlib
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.ai.ingestion import chunk_extracted_sections, extract_document_sections
from nbos.ai.providers.base import EmbeddingProvider
from nbos.ai.registry import ProviderStatus, inspect_provider_status
from nbos.core.config import Settings
from nbos.core.errors import AuthorizationError, NotFoundError, ValidationError
from nbos.db.models import AIExecutionRecord, AIKnowledgeCollection, AIKnowledgeSource
from nbos.db.repository import TenantContext
from nbos.domain.permissions import VALID_PERMISSION_CODES
from nbos.schemas.ai import AIKnowledgeSourceCreate, AIKnowledgeSourceRead
from nbos.services.audit_service import record_audit_event
from nbos.services.rag_service import (
    _index_chunks_for_source,
    _source_to_read,
    record_knowledge_version,
)


def get_ai_status(settings: Settings) -> ProviderStatus:
    return inspect_provider_status(settings)


async def register_knowledge_source(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: AIKnowledgeSourceCreate,
    ip_address: str,
    embedding_provider: EmbeddingProvider | None = None,
    settings: Settings | None = None,
) -> AIKnowledgeSourceRead:
    if payload.required_permission not in VALID_PERMISSION_CODES:
        raise ValidationError(
            f"Unknown permission '{payload.required_permission}' for knowledge source."
        )
    if payload.required_permission not in tenant.permissions:
        raise AuthorizationError(
            "You cannot assign a required permission that you do not hold."
        )

    if payload.collection_id is not None:
        coll = (
            await session.execute(
                select(AIKnowledgeCollection).where(
                    AIKnowledgeCollection.id == payload.collection_id,
                    AIKnowledgeCollection.organization_id == tenant.organization_id,
                )
            )
        ).scalar_one_or_none()
        if coll is None:
            raise NotFoundError("Knowledge collection was not found.")
        if coll.required_permission not in tenant.permissions:
            raise AuthorizationError("You do not have access to this collection.")

    source = AIKnowledgeSource(
        organization_id=tenant.organization_id,
        collection_id=payload.collection_id,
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

    if payload.content_text and payload.content_text.strip() and embedding_provider and settings:
        clean_text = payload.content_text.strip()
        source.extracted_text = clean_text
        source.content_sha256 = hashlib.sha256(clean_text.encode("utf-8")).hexdigest()
        source.file_size_bytes = len(clean_text.encode("utf-8"))
        sections = extract_document_sections(
            ext=".md",
            raw_bytes=source.extracted_text.encode("utf-8"),
        )
        drafts = chunk_extracted_sections(
            sections,
            chunk_size=settings.ai_rag_chunk_size,
            chunk_overlap=settings.ai_rag_chunk_overlap,
        )
        await _index_chunks_for_source(
            session,
            tenant=tenant,
            source=source,
            chunk_drafts=drafts,
            embedding_provider=embedding_provider,
        )
        await record_knowledge_version(
            session, tenant=tenant, source=source, notes="Pasted text ingested"
        )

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

    loaded = (
        await session.execute(
            select(AIKnowledgeSource)
            .where(AIKnowledgeSource.id == source.id)
            .options(selectinload(AIKnowledgeSource.collection))
        )
    ).scalar_one()
    return _source_to_read(loaded)


async def list_knowledge_sources(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    collection_id: uuid.UUID | None = None,
) -> list[AIKnowledgeSourceRead]:
    stmt = (
        select(AIKnowledgeSource)
        .where(AIKnowledgeSource.organization_id == tenant.organization_id)
        .options(selectinload(AIKnowledgeSource.collection))
        .order_by(AIKnowledgeSource.created_at.desc())
    )
    if collection_id is not None:
        stmt = stmt.where(AIKnowledgeSource.collection_id == collection_id)
    rows = (await session.execute(stmt)).scalars().all()
    return [
        _source_to_read(s)
        for s in rows
        if s.required_permission in tenant.permissions
        and (s.collection is None or s.collection.required_permission in tenant.permissions)
    ]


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
