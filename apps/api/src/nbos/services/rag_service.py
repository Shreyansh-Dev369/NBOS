"""RAG knowledge collections, secure ingestion, pgvector indexing, and permission-aware search."""

from __future__ import annotations

import hashlib
import math
import re
import time
import uuid
from datetime import UTC, datetime

import httpx
from sqlalchemy import and_, case, delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.ai.ingestion import (
    DocumentChunkDraft,
    DocumentExtractionError,
    chunk_extracted_sections,
    extract_document_sections,
    validate_upload_file,
)
from nbos.ai.providers.base import EmbeddingProvider
from nbos.ai.providers.unconfigured import UnconfiguredEmbeddingProvider
from nbos.ai.security import extract_safe_text_from_html, validate_outbound_url
from nbos.core.config import Settings
from nbos.core.errors import (
    AppError,
    AuthorizationError,
    ConflictError,
    ModuleDisabledError,
    NotFoundError,
    ValidationError,
)
from nbos.db.models import (
    AIKnowledgeChunk,
    AIKnowledgeCollection,
    AIKnowledgeSource,
    AIKnowledgeVersion,
)
from nbos.db.repository import TenantContext
from nbos.domain.permissions import VALID_PERMISSION_CODES
from nbos.schemas.ai import (
    AIKnowledgeBusinessSyncCreate,
    AIKnowledgeChunkRead,
    AIKnowledgeCollectionCreate,
    AIKnowledgeCollectionUpdate,
    AIKnowledgeSourceDetailRead,
    AIKnowledgeSourceRead,
    AIKnowledgeSourceUpdate,
    AIKnowledgeURLIngestCreate,
    AIKnowledgeVersionRead,
    RAGRetrievedChunkRead,
    RAGSearchDiagnosticsRead,
    RAGSearchDiagnosticsResponse,
)
from nbos.services.ai_usage_service import enforce_tenant_ai_quota, record_ai_execution
from nbos.services.audit_service import record_audit_event
from nbos.services.crm_service import get_deal_detail, get_lead_detail
from nbos.services.erp_service import get_customer_detail
from nbos.services.project_service import get_project_detail

_MAX_URL_FETCH_BYTES = 2 * 1024 * 1024


def _source_to_read(source: AIKnowledgeSource) -> AIKnowledgeSourceRead:
    return AIKnowledgeSourceRead(
        id=source.id,
        organization_id=source.organization_id,
        collection_id=source.collection_id,
        collection_name=source.collection.name if source.collection else None,
        title=source.title,
        source_type=source.source_type,
        status=source.status,
        required_permission=source.required_permission,
        filename=source.filename,
        source_url=source.source_url,
        sync_entity_type=source.sync_entity_type,
        sync_entity_id=source.sync_entity_id,
        mime_type=source.mime_type,
        file_size_bytes=source.file_size_bytes,
        content_sha256=source.content_sha256,
        version=source.version,
        error_message=source.error_message,
        embedding_provider=source.embedding_provider,
        embedding_model=source.embedding_model,
        embedding_dim=source.embedding_dim,
        indexed_at=source.indexed_at,
        chunk_count=source.chunk_count,
        metadata_json=source.metadata_json,
        created_at=source.created_at,
    )


async def record_knowledge_version(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    source: AIKnowledgeSource,
    notes: str = "",
) -> None:
    session.add(
        AIKnowledgeVersion(
            organization_id=tenant.organization_id,
            source_id=source.id,
            version=source.version,
            content_sha256=source.content_sha256,
            chunk_count=source.chunk_count,
            embedding_provider=source.embedding_provider,
            embedding_model=source.embedding_model,
            embedding_dim=source.embedding_dim,
            status=source.status,
            notes=notes[:300],
            created_by_user_id=tenant.user_id,
        )
    )
    await session.flush()


def _cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


async def create_collection(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: AIKnowledgeCollectionCreate,
    ip_address: str,
) -> AIKnowledgeCollection:
    if payload.required_permission not in VALID_PERMISSION_CODES:
        raise ValidationError(
            f"Unknown permission '{payload.required_permission}' for knowledge collection."
        )
    if payload.required_permission not in tenant.permissions:
        raise AuthorizationError(
            "You cannot create a collection requiring a permission you do not hold."
        )

    existing = (
        await session.execute(
            select(AIKnowledgeCollection).where(
                AIKnowledgeCollection.organization_id == tenant.organization_id,
                AIKnowledgeCollection.name == payload.name.strip(),
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError(f"Collection '{payload.name.strip()}' already exists.")

    coll = AIKnowledgeCollection(
        organization_id=tenant.organization_id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        required_permission=payload.required_permission,
        created_by_user_id=tenant.user_id,
    )
    session.add(coll)
    await session.flush()
    await record_audit_event(
        session,
        action="ai.collection.create",
        entity_type="ai_knowledge_collection",
        entity_id=str(coll.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"name": coll.name, "required_permission": coll.required_permission},
    )
    await session.commit()
    await session.refresh(coll)
    return coll


async def list_collections(
    session: AsyncSession, *, tenant: TenantContext
) -> list[AIKnowledgeCollection]:
    rows = (
        await session.execute(
            select(AIKnowledgeCollection)
            .where(AIKnowledgeCollection.organization_id == tenant.organization_id)
            .order_by(AIKnowledgeCollection.name.asc())
        )
    ).scalars().all()
    return [c for c in rows if c.required_permission in tenant.permissions]


async def update_collection(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    collection_id: uuid.UUID,
    payload: AIKnowledgeCollectionUpdate,
    ip_address: str,
) -> AIKnowledgeCollection:
    coll = (
        await session.execute(
            select(AIKnowledgeCollection).where(
                AIKnowledgeCollection.id == collection_id,
                AIKnowledgeCollection.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if coll is None:
        raise NotFoundError("Knowledge collection was not found.")
    if coll.required_permission not in tenant.permissions:
        raise AuthorizationError("You do not have access to this knowledge collection.")

    if payload.required_permission is not None:
        if payload.required_permission not in VALID_PERMISSION_CODES:
            raise ValidationError(f"Unknown permission '{payload.required_permission}'.")
        if payload.required_permission not in tenant.permissions:
            raise AuthorizationError(
                "You cannot set a collection permission that you do not hold."
            )
        coll.required_permission = payload.required_permission
    if payload.name is not None:
        clean_name = payload.name.strip()
        dup = (
            await session.execute(
                select(AIKnowledgeCollection).where(
                    AIKnowledgeCollection.organization_id == tenant.organization_id,
                    AIKnowledgeCollection.name == clean_name,
                    AIKnowledgeCollection.id != coll.id,
                )
            )
        ).scalar_one_or_none()
        if dup is not None:
            raise ConflictError(f"Collection '{clean_name}' already exists.")
        coll.name = clean_name
    if payload.description is not None:
        coll.description = payload.description.strip()

    await record_audit_event(
        session,
        action="ai.collection.update",
        entity_type="ai_knowledge_collection",
        entity_id=str(coll.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"name": coll.name, "required_permission": coll.required_permission},
    )
    await session.commit()
    await session.refresh(coll)
    return coll


async def delete_collection(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    collection_id: uuid.UUID,
    ip_address: str,
) -> None:
    coll = (
        await session.execute(
            select(AIKnowledgeCollection).where(
                AIKnowledgeCollection.id == collection_id,
                AIKnowledgeCollection.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if coll is None:
        raise NotFoundError("Knowledge collection was not found.")
    if coll.required_permission not in tenant.permissions:
        raise AuthorizationError("You do not have access to this knowledge collection.")

    name = coll.name
    if coll.required_permission and coll.required_permission != "ai.use":
        child_sources = (
            await session.execute(
                select(AIKnowledgeSource).where(
                    AIKnowledgeSource.organization_id == tenant.organization_id,
                    AIKnowledgeSource.collection_id == coll.id,
                )
            )
        ).scalars().all()
        for src in child_sources:
            if src.required_permission == "ai.use":
                src.required_permission = coll.required_permission
            src.collection_id = None
    await session.delete(coll)
    await record_audit_event(
        session,
        action="ai.collection.delete",
        entity_type="ai_knowledge_collection",
        entity_id=str(collection_id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"name": name},
    )
    await session.commit()


async def _index_chunks_for_source(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    source: AIKnowledgeSource,
    chunk_drafts: list[DocumentChunkDraft],
    embedding_provider: EmbeddingProvider,
) -> None:
    """Idempotently replace chunks for `source` and generate embeddings when configured."""
    if not isinstance(embedding_provider, UnconfiguredEmbeddingProvider):
        await enforce_tenant_ai_quota(
            session,
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
        )

    await session.execute(
        delete(AIKnowledgeChunk).where(
            AIKnowledgeChunk.organization_id == tenant.organization_id,
            AIKnowledgeChunk.source_id == source.id,
        )
    )

    if isinstance(embedding_provider, UnconfiguredEmbeddingProvider):
        for draft in chunk_drafts:
            session.add(
                AIKnowledgeChunk(
                    organization_id=tenant.organization_id,
                    source_id=source.id,
                    chunk_index=draft.chunk_index,
                    heading=draft.heading,
                    page_number=draft.page_number,
                    token_estimate=draft.token_estimate,
                    content=draft.content,
                    embedding=None,
                    embedding_provider="",
                    embedding_model="",
                    embedding_dim=0,
                    metadata_json={
                        "heading": draft.heading,
                        "page_number": draft.page_number,
                    },
                )
            )
        source.chunk_count = len(chunk_drafts)
        source.status = "chunked_unembedded"
        source.error_message = (
            "Document extracted and chunked; configure EMBEDDING_PROVIDER and reprocess to index."
        )
        return

    started = time.perf_counter()
    vectors: list[list[float]] = []
    emb_tokens = 0
    emb_dim = 0

    try:
        batch_size = 24
        for offset in range(0, len(chunk_drafts), batch_size):
            batch = chunk_drafts[offset : offset + batch_size]
            resp = await embedding_provider.embed(texts=[d.content for d in batch])
            if len(resp.vectors) != len(batch):
                raise AppError(
                    code="embedding_provider_error",
                    message="Embedding count did not match chunk count.",
                    status_code=502,
                )
            if resp.dimension <= 0:
                raise AppError(
                    code="embedding_provider_error",
                    message="Embedding dimension must be positive.",
                    status_code=502,
                )
            if emb_dim == 0:
                emb_dim = resp.dimension
            elif resp.dimension != emb_dim:
                raise AppError(
                    code="embedding_dimension_mismatch",
                    message="Embedding dimensions diverged across batches.",
                    status_code=502,
                )
            vectors.extend(resp.vectors)
            emb_tokens += resp.total_tokens
    except AppError as exc:
        latency_ms = int((time.perf_counter() - started) * 1000)
        await record_ai_execution(
            session,
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            provider=embedding_provider.provider_name,
            model=embedding_provider.model_name,
            request_type="embedding",
            action_type="ai.knowledge.embed",
            prompt_summary=f"Embed {source.title}",
            status="failed",
            error_code=exc.code,
            latency_ms=latency_ms,
        )
        source.status = "failed"
        source.error_message = exc.message
        source.chunk_count = 0
        return

    for draft, vec in zip(chunk_drafts, vectors, strict=True):
        session.add(
            AIKnowledgeChunk(
                organization_id=tenant.organization_id,
                source_id=source.id,
                chunk_index=draft.chunk_index,
                heading=draft.heading,
                page_number=draft.page_number,
                token_estimate=draft.token_estimate,
                content=draft.content,
                embedding=vec,
                embedding_provider=embedding_provider.provider_name,
                embedding_model=embedding_provider.model_name,
                embedding_dim=emb_dim,
                metadata_json={"heading": draft.heading, "page_number": draft.page_number},
            )
        )

    source.chunk_count = len(chunk_drafts)
    source.embedding_provider = embedding_provider.provider_name
    source.embedding_model = embedding_provider.model_name
    source.embedding_dim = emb_dim
    source.indexed_at = datetime.now(UTC)
    source.status = "indexed"
    source.error_message = ""

    latency_ms = int((time.perf_counter() - started) * 1000)
    await record_ai_execution(
        session,
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        provider=embedding_provider.provider_name,
        model=embedding_provider.model_name,
        request_type="embedding",
        action_type="ai.knowledge.embed",
        prompt_summary=f"Indexed {len(chunk_drafts)} chunks for {source.title}",
        status="success",
        input_tokens=emb_tokens,
        total_tokens=emb_tokens,
        latency_ms=latency_ms,
        metadata={"source_id": str(source.id), "embedding_dim": emb_dim},
    )


async def upload_and_ingest_document(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    file_bytes: bytes,
    filename: str,
    mime_type: str,
    title: str | None,
    collection_id: uuid.UUID | None,
    required_permission: str,
    embedding_provider: EmbeddingProvider,
    settings: Settings,
    ip_address: str,
) -> AIKnowledgeSourceRead:
    if required_permission not in VALID_PERMISSION_CODES:
        raise ValidationError(
            f"Unknown permission '{required_permission}' for knowledge document."
        )
    if required_permission not in tenant.permissions:
        raise AuthorizationError(
            "You cannot upload a document requiring a permission you do not hold."
        )

    collection: AIKnowledgeCollection | None = None
    if collection_id is not None:
        collection = (
            await session.execute(
                select(AIKnowledgeCollection).where(
                    AIKnowledgeCollection.id == collection_id,
                    AIKnowledgeCollection.organization_id == tenant.organization_id,
                )
            )
        ).scalar_one_or_none()
        if collection is None:
            raise NotFoundError("Knowledge collection was not found.")
        if collection.required_permission not in tenant.permissions:
            raise AuthorizationError("You do not have access to this collection.")

    clean_name, ext, sha256 = validate_upload_file(
        filename=filename,
        mime_type=mime_type,
        raw_bytes=file_bytes,
        max_bytes=settings.ai_max_upload_bytes,
    )

    doc_title = (title or clean_name).strip()[:200]
    source = AIKnowledgeSource(
        organization_id=tenant.organization_id,
        collection_id=collection_id,
        title=doc_title,
        source_type=ext.lstrip("."),
        status="processing",
        required_permission=required_permission,
        filename=clean_name,
        mime_type=(mime_type or "application/octet-stream")[:120],
        file_size_bytes=len(file_bytes),
        content_sha256=sha256,
        extracted_text="",
        version=1,
        chunk_count=0,
        created_by_user_id=tenant.user_id,
        metadata_json={"original_extension": ext},
    )
    session.add(source)
    await session.flush()

    try:
        sections = extract_document_sections(ext=ext, raw_bytes=file_bytes)
        drafts = chunk_extracted_sections(
            sections,
            chunk_size=settings.ai_rag_chunk_size,
            chunk_overlap=settings.ai_rag_chunk_overlap,
        )
        if not drafts:
            raise DocumentExtractionError("Extracted document produced zero usable chunks.")
        source.extracted_text = "\n\n".join(
            f"{f'## {s.heading}\n' if s.heading else ''}{s.text}" for s in sections
        )
        await _index_chunks_for_source(
            session,
            tenant=tenant,
            source=source,
            chunk_drafts=drafts,
            embedding_provider=embedding_provider,
        )
        await record_knowledge_version(
            session, tenant=tenant, source=source, notes="Uploaded and extracted file"
        )
    except DocumentExtractionError as exc:
        source.status = "failed"
        source.error_message = str(exc)
        source.chunk_count = 0
        await record_knowledge_version(
            session,
            tenant=tenant,
            source=source,
            notes=f"Extraction failed: {source.error_message[:120]}",
        )

    await record_audit_event(
        session,
        action="ai.knowledge.upload",
        entity_type="ai_knowledge_source",
        entity_id=str(source.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        outcome="failure" if source.status == "failed" else "success",
        metadata={
            "filename": source.filename,
            "status": source.status,
            "chunk_count": source.chunk_count,
            "sha256": source.content_sha256,
        },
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


async def reprocess_knowledge_source(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    source_id: uuid.UUID,
    embedding_provider: EmbeddingProvider,
    settings: Settings,
    ip_address: str,
) -> AIKnowledgeSourceRead:
    source = (
        await session.execute(
            select(AIKnowledgeSource)
            .where(
                AIKnowledgeSource.id == source_id,
                AIKnowledgeSource.organization_id == tenant.organization_id,
            )
            .options(selectinload(AIKnowledgeSource.collection))
        )
    ).scalar_one_or_none()
    if source is None:
        raise NotFoundError("Knowledge document was not found.")
    if source.required_permission not in tenant.permissions or (
        source.collection is not None
        and source.collection.required_permission not in tenant.permissions
    ):
        raise AuthorizationError("You do not have permission to reprocess this document.")
    if not source.extracted_text.strip():
        raise ValidationError("Document has no extracted text available to reprocess.")

    sections = extract_document_sections(
        ext=".md",
        raw_bytes=source.extracted_text.encode("utf-8"),
    )
    drafts = chunk_extracted_sections(
        sections,
        chunk_size=settings.ai_rag_chunk_size,
        chunk_overlap=settings.ai_rag_chunk_overlap,
    )
    source.version += 1
    await _index_chunks_for_source(
        session,
        tenant=tenant,
        source=source,
        chunk_drafts=drafts,
        embedding_provider=embedding_provider,
    )
    await record_knowledge_version(
        session, tenant=tenant, source=source, notes="Reprocessed chunks/embeddings"
    )
    await record_audit_event(
        session,
        action="ai.knowledge.reprocess",
        entity_type="ai_knowledge_source",
        entity_id=str(source.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"version": source.version, "status": source.status},
    )
    await session.commit()
    await session.refresh(source)
    return _source_to_read(source)


async def update_knowledge_source(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    source_id: uuid.UUID,
    payload: AIKnowledgeSourceUpdate,
    embedding_provider: EmbeddingProvider,
    settings: Settings,
    ip_address: str,
) -> AIKnowledgeSourceRead:
    source = (
        await session.execute(
            select(AIKnowledgeSource)
            .where(
                AIKnowledgeSource.id == source_id,
                AIKnowledgeSource.organization_id == tenant.organization_id,
            )
            .options(selectinload(AIKnowledgeSource.collection))
        )
    ).scalar_one_or_none()
    if source is None:
        raise NotFoundError("Knowledge document was not found.")
    if source.required_permission not in tenant.permissions or (
        source.collection is not None
        and source.collection.required_permission not in tenant.permissions
    ):
        raise AuthorizationError("You do not have access to update this knowledge document.")

    if payload.required_permission is not None:
        if payload.required_permission not in VALID_PERMISSION_CODES:
            raise ValidationError(f"Unknown permission '{payload.required_permission}'.")
        if payload.required_permission not in tenant.permissions:
            raise AuthorizationError(
                "You cannot assign a required permission that you do not hold."
            )
        source.required_permission = payload.required_permission

    if payload.clear_collection:
        source.collection_id = None
    elif payload.collection_id is not None:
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
        source.collection_id = coll.id

    if payload.title is not None:
        source.title = payload.title.strip()[:200]

    if payload.content_text is not None:
        clean_text = payload.content_text.strip()
        if not clean_text:
            raise ValidationError("Updated knowledge content cannot be empty.")
        source.extracted_text = clean_text
        source.content_sha256 = hashlib.sha256(clean_text.encode("utf-8")).hexdigest()
        source.file_size_bytes = len(clean_text.encode("utf-8"))
        source.version += 1
        sections = extract_document_sections(
            ext=".md", raw_bytes=clean_text.encode("utf-8")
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
            session, tenant=tenant, source=source, notes="Content edited & re-indexed"
        )

    await record_audit_event(
        session,
        action="ai.knowledge.update",
        entity_type="ai_knowledge_source",
        entity_id=str(source.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"title": source.title, "version": source.version},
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


async def ingest_url_source(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: AIKnowledgeURLIngestCreate,
    embedding_provider: EmbeddingProvider,
    settings: Settings,
    ip_address: str,
) -> AIKnowledgeSourceRead:
    """Fetch a public HTTP/HTTPS URL safely (SSRF-blocked), extract text, chunk, and index."""
    if payload.required_permission not in VALID_PERMISSION_CODES:
        raise ValidationError(f"Unknown permission '{payload.required_permission}'.")
    if payload.required_permission not in tenant.permissions:
        raise AuthorizationError(
            "You cannot ingest a document requiring a permission you do not hold."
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

    current_url = validate_outbound_url(payload.url, allow_private_loopback=False)
    try:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=False) as client:
            resp = await client.get(
                current_url,
                headers={"User-Agent": "NBOS-RAG-Fetcher/1.0 (+https://nbos.app)"},
            )
            hops = 0
            while resp.is_redirect and hops < 2:
                loc = resp.headers.get("location", "")
                if not loc:
                    break
                next_url = str(resp.url.join(loc))
                current_url = validate_outbound_url(next_url, allow_private_loopback=False)
                resp = await client.get(
                    current_url,
                    headers={"User-Agent": "NBOS-RAG-Fetcher/1.0 (+https://nbos.app)"},
                )
                hops += 1
    except httpx.TimeoutException as exc:
        raise AppError(
            code="url_fetch_timeout",
            message="Fetching URL timed out after 15 seconds.",
            status_code=504,
        ) from exc
    except httpx.RequestError as exc:
        raise AppError(
            code="url_fetch_failed",
            message="Unable to fetch content from target URL.",
            status_code=502,
        ) from exc

    if resp.status_code >= 400:
        raise AppError(
            code="url_fetch_failed",
            message=f"Target URL returned HTTP {resp.status_code}.",
            status_code=502,
        )

    raw_bytes = resp.content[: _MAX_URL_FETCH_BYTES + 1]
    if len(raw_bytes) > _MAX_URL_FETCH_BYTES:
        raise ValidationError("URL content exceeds 2 MB safety limit.")

    ctype = (resp.headers.get("content-type") or "").split(";")[0].strip().lower()
    if not ctype or ctype not in {
        "text/plain",
        "text/markdown",
        "text/x-markdown",
        "text/html",
        "application/xhtml+xml",
    }:
        raise ValidationError(
            f"Unsupported URL content-type '{ctype or 'missing'}' for safe text ingestion."
        )

    text = (
        extract_safe_text_from_html(raw_bytes)
        if "html" in ctype or b"<html" in raw_bytes[:512].lower()
        else raw_bytes.decode("utf-8", errors="replace").strip()
    )
    if not text:
        raise ValidationError("URL did not contain extractable text content.")

    sha256 = hashlib.sha256(text.encode("utf-8")).hexdigest()
    source = AIKnowledgeSource(
        organization_id=tenant.organization_id,
        collection_id=payload.collection_id,
        title=(payload.title or current_url)[:200],
        source_type="url",
        source_url=current_url[:1024],
        status="processing",
        required_permission=payload.required_permission,
        mime_type=ctype or "text/plain",
        file_size_bytes=len(raw_bytes),
        content_sha256=sha256,
        extracted_text=text,
        version=1,
        chunk_count=0,
        created_by_user_id=tenant.user_id,
        metadata_json={"fetched_url": current_url},
    )
    session.add(source)
    await session.flush()

    sections = extract_document_sections(ext=".md", raw_bytes=text.encode("utf-8"))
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
        session, tenant=tenant, source=source, notes=f"Fetched from {current_url[:120]}"
    )
    await record_audit_event(
        session,
        action="ai.knowledge.url_ingest",
        entity_type="ai_knowledge_source",
        entity_id=str(source.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"url": current_url, "status": source.status},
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


async def sync_business_record_to_knowledge(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: AIKnowledgeBusinessSyncCreate,
    embedding_provider: EmbeddingProvider,
    settings: Settings,
    ip_address: str,
) -> AIKnowledgeSourceRead:
    """Index an authorized NBOS business record snapshot preserving RBAC & tenant isolation."""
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

    if payload.entity_type == "project":
        if "projects" not in tenant.enabled_modules:
            raise ModuleDisabledError("projects")
        if "projects.read" not in tenant.permissions:
            raise AuthorizationError("Permission 'projects.read' required to sync a project.")
        proj = await get_project_detail(session, tenant=tenant, project_id=payload.entity_id)
        title = f"Project {proj.code}: {proj.name}"
        req_perm = "projects.read"
        snapshot = (
            f"# {title}\n"
            f"Status: {proj.status} | Priority: {proj.priority} | "
            f"Progress: {proj.progress_percent}%\n"
            f"Owner: {proj.owner_name or 'Unassigned'} | Customer: {proj.customer_name or 'None'}\n"
            f"Dates: {proj.start_date or '—'} to {proj.target_end_date or '—'}\n\n"
            f"## Description\n{proj.description or 'No description provided.'}\n\n"
            f"## Milestones ({len(proj.milestones)})\n"
            + "\n".join(
                f"- {m.title} ({m.status}, due {m.due_date or 'none'})"
                for m in proj.milestones
            )
            + f"\n\n## Tasks ({proj.total_tasks} total, {proj.overdue_tasks} overdue)\n"
            + "\n".join(
                f"- [{t.status}] {t.title} "
                f"(Priority: {t.priority}, Assignee: {t.assignee_name or 'Unassigned'})"
                for t in proj.tasks[:30]
            )
        )
    elif payload.entity_type == "crm_deal":
        if "crm" not in tenant.enabled_modules:
            raise ModuleDisabledError("crm")
        if "crm.read" not in tenant.permissions:
            raise AuthorizationError("Permission 'crm.read' required to sync a CRM deal.")
        deal = await get_deal_detail(session, tenant=tenant, deal_id=payload.entity_id)
        title = f"CRM Deal: {deal.title}"
        req_perm = "crm.read"
        snapshot = (
            f"# {title}\n"
            f"Stage: {deal.stage_name} | Status: {deal.status} | "
            f"Value: {deal.currency} {deal.value_amount}\n"
            f"Company: {deal.company_name or 'None'} | Owner: {deal.owner_name or 'Unassigned'}\n"
            f"Expected Close: {deal.expected_close_date or '—'}\n\n"
            f"## Notes\n{deal.notes or 'No notes.'}"
        )
    elif payload.entity_type == "crm_lead":
        if "crm" not in tenant.enabled_modules:
            raise ModuleDisabledError("crm")
        if "crm.read" not in tenant.permissions:
            raise AuthorizationError("Permission 'crm.read' required to sync a CRM lead.")
        lead = await get_lead_detail(session, tenant=tenant, lead_id=payload.entity_id)
        title = f"CRM Lead: {lead.full_name}"
        req_perm = "crm.read"
        snapshot = (
            f"# {title}\n"
            f"Status: {lead.status} | Source: {lead.source} | "
            f"Company: {lead.company_name or 'None'}\n"
            f"Owner: {lead.owner_name or 'Unassigned'}\n\n"
            f"## Notes\n{lead.notes or 'No notes.'}"
        )
    else:
        if "erp_core" not in tenant.enabled_modules:
            raise ModuleDisabledError("erp_core")
        if "erp_core.read" not in tenant.permissions:
            raise AuthorizationError("Permission 'erp_core.read' required to sync an ERP customer.")
        cust = await get_customer_detail(session, tenant=tenant, customer_id=payload.entity_id)
        title = f"Customer {cust.customer_code}: {cust.name}"
        req_perm = "erp_core.read"
        snapshot = (
            f"# {title}\n"
            f"Status: {cust.status} | Orders: {len(cust.sales)} | "
            f"Total Sales: {cust.total_sales_amount}\n\n"
            f"## Recent Sales\n"
            + "\n".join(
                f"- {s.reference_number} on {s.sale_date}: "
                f"{s.total_amount} ({s.status})"
                for s in cust.sales[:15]
            )
        )

    existing = (
        await session.execute(
            select(AIKnowledgeSource).where(
                AIKnowledgeSource.organization_id == tenant.organization_id,
                AIKnowledgeSource.sync_entity_type == payload.entity_type,
                AIKnowledgeSource.sync_entity_id == payload.entity_id,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        _ensure_knowledge_source_access(existing, tenant)
    sha256 = hashlib.sha256(snapshot.encode("utf-8")).hexdigest()

    if existing is None:
        source = AIKnowledgeSource(
            organization_id=tenant.organization_id,
            collection_id=payload.collection_id,
            title=title[:200],
            source_type="business_record",
            sync_entity_type=payload.entity_type,
            sync_entity_id=payload.entity_id,
            status="processing",
            required_permission=req_perm,
            mime_type="text/markdown",
            file_size_bytes=len(snapshot.encode("utf-8")),
            content_sha256=sha256,
            extracted_text=snapshot,
            version=1,
            chunk_count=0,
            created_by_user_id=tenant.user_id,
            metadata_json={
                "sync_entity_type": payload.entity_type,
                "sync_entity_id": str(payload.entity_id),
            },
        )
        session.add(source)
        await session.flush()
        note = f"Synced {payload.entity_type} record"
    else:
        source = existing
        source.title = title[:200]
        source.required_permission = req_perm
        if payload.collection_id is not None:
            source.collection_id = payload.collection_id
        source.extracted_text = snapshot
        source.content_sha256 = sha256
        source.file_size_bytes = len(snapshot.encode("utf-8"))
        source.version += 1
        note = f"Refreshed {payload.entity_type} snapshot"

    sections = extract_document_sections(ext=".md", raw_bytes=snapshot.encode("utf-8"))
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
    await record_knowledge_version(session, tenant=tenant, source=source, notes=note)
    await record_audit_event(
        session,
        action="ai.knowledge.sync_record",
        entity_type="ai_knowledge_source",
        entity_id=str(source.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "sync_entity_type": payload.entity_type,
            "sync_entity_id": str(payload.entity_id),
        },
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


def _ensure_knowledge_source_access(
    source: AIKnowledgeSource, tenant: TenantContext
) -> None:
    if source.required_permission not in tenant.permissions or (
        source.collection is not None
        and source.collection.required_permission not in tenant.permissions
    ):
        raise AuthorizationError("You do not have access to this knowledge document.")


async def get_knowledge_source_detail(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    source_id: uuid.UUID,
) -> AIKnowledgeSourceDetailRead:
    source = (
        await session.execute(
            select(AIKnowledgeSource)
            .where(
                AIKnowledgeSource.id == source_id,
                AIKnowledgeSource.organization_id == tenant.organization_id,
            )
            .options(
                selectinload(AIKnowledgeSource.collection),
                selectinload(AIKnowledgeSource.chunks),
                selectinload(AIKnowledgeSource.versions),
            )
        )
    ).scalar_one_or_none()
    if source is None:
        raise NotFoundError("Knowledge document was not found.")
    _ensure_knowledge_source_access(source, tenant)

    base = _source_to_read(source)
    return AIKnowledgeSourceDetailRead(
        **base.model_dump(),
        extracted_text_preview=source.extracted_text[:4000],
        chunks=[
            AIKnowledgeChunkRead.model_validate(c, from_attributes=True)
            for c in source.chunks
        ],
        versions=[
            AIKnowledgeVersionRead.model_validate(v, from_attributes=True)
            for v in source.versions
        ],
    )


async def delete_knowledge_source(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    source_id: uuid.UUID,
    ip_address: str,
) -> None:
    source = (
        await session.execute(
            select(AIKnowledgeSource)
            .where(
                AIKnowledgeSource.id == source_id,
                AIKnowledgeSource.organization_id == tenant.organization_id,
            )
            .options(selectinload(AIKnowledgeSource.collection))
        )
    ).scalar_one_or_none()
    if source is None:
        raise NotFoundError("Knowledge document was not found.")
    _ensure_knowledge_source_access(source, tenant)

    await session.execute(
        delete(AIKnowledgeChunk).where(
            AIKnowledgeChunk.organization_id == tenant.organization_id,
            AIKnowledgeChunk.source_id == source.id,
        )
    )
    meta = {"title": source.title, "filename": source.filename, "version": source.version}
    await session.delete(source)
    await record_audit_event(
        session,
        action="ai.knowledge.delete",
        entity_type="ai_knowledge_source",
        entity_id=str(source_id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata=meta,
    )
    await session.commit()


_STOPWORDS = frozenset(
    {"what", "when", "where", "which", "with", "that", "this", "from", "have", "about"}
)


def _lexical_overlap_score(
    query_text: str, *, content: str, heading: str, title: str
) -> float:
    tokens = {
        t
        for t in re.findall(r"[a-z0-9_-]{2,}", query_text.lower())
        if t not in _STOPWORDS
    }
    if not tokens:
        return 0.0
    hay = f"{title} {heading} {content}".lower()
    matched = sum(1 for tok in tokens if tok in hay)
    return round(matched / len(tokens), 4)


def _deduplicate_hits(hits: list[RAGRetrievedChunkRead], limit: int) -> list[RAGRetrievedChunkRead]:
    deduped: list[RAGRetrievedChunkRead] = []
    seen_prefixes: set[tuple[uuid.UUID, str]] = set()
    for h in hits:
        norm_prefix = re.sub(r"\s+", " ", h.content.strip().lower())[:140]
        key = (h.source_id, norm_prefix)
        if key in seen_prefixes:
            continue
        seen_prefixes.add(key)
        deduped.append(h)
        if len(deduped) >= limit:
            break
    return deduped


async def search_rag_with_diagnostics(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    query_text: str,
    embedding_provider: EmbeddingProvider,
    settings: Settings,
    collection_id: uuid.UUID | None = None,
    top_k: int | None = None,
    min_similarity: float | None = None,
) -> RAGSearchDiagnosticsResponse:
    """Execute tenant- & RBAC-filtered hybrid vector + lexical search with retrieval diagnostics."""
    t_start = time.perf_counter()
    clean_query = query_text.strip()
    k = top_k or settings.ai_rag_top_k
    if not clean_query or isinstance(embedding_provider, UnconfiguredEmbeddingProvider):
        return RAGSearchDiagnosticsResponse(
            chunks=[],
            diagnostics=RAGSearchDiagnosticsRead(
                query_ms=0,
                mode="unconfigured",
                embedding_configured=False,
                embedding_model="unconfigured",
                candidate_count=0,
                returned_count=0,
                stale_model_sources_count=0,
            ),
        )

    await enforce_tenant_ai_quota(
        session,
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
    )

    started = time.perf_counter()
    emb_resp = await embedding_provider.embed(texts=[clean_query])
    query_vec = emb_resp.vectors[0] if emb_resp.vectors else []
    dim = len(query_vec)
    if dim == 0:
        return RAGSearchDiagnosticsResponse(
            chunks=[],
            diagnostics=RAGSearchDiagnosticsRead(
                query_ms=int((time.perf_counter() - t_start) * 1000),
                mode="empty_embedding",
                embedding_configured=True,
                embedding_model=embedding_provider.model_name,
                candidate_count=0,
                returned_count=0,
                stale_model_sources_count=0,
            ),
        )

    latency_ms = int((time.perf_counter() - started) * 1000)
    await record_ai_execution(
        session,
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        provider=embedding_provider.provider_name,
        model=embedding_provider.model_name,
        request_type="embedding",
        action_type="ai.rag.query_embed",
        prompt_summary="Query embedding for knowledge retrieval",
        status="success",
        input_tokens=emb_resp.total_tokens,
        total_tokens=emb_resp.total_tokens,
        latency_ms=latency_ms,
    )

    threshold = min_similarity if min_similarity is not None else settings.ai_rag_min_similarity
    perms = tuple(tenant.permissions) or ("__none__",)

    stale_count = int(
        (
            await session.execute(
                select(func.count(AIKnowledgeSource.id)).where(
                    AIKnowledgeSource.organization_id == tenant.organization_id,
                    AIKnowledgeSource.status == "indexed",
                    AIKnowledgeSource.embedding_model != embedding_provider.model_name,
                )
            )
        ).scalar_one()
    )

    # Authorization predicates ALWAYS applied directly in SQL BEFORE similarity sorting & LIMIT
    filters = [
        AIKnowledgeChunk.organization_id == tenant.organization_id,
        AIKnowledgeSource.organization_id == tenant.organization_id,
        AIKnowledgeSource.status == "indexed",
        AIKnowledgeSource.required_permission.in_(perms),
        or_(
            AIKnowledgeSource.collection_id.is_(None),
            AIKnowledgeCollection.required_permission.in_(perms),
        ),
        AIKnowledgeChunk.embedding.is_not(None),
        AIKnowledgeChunk.embedding_model == embedding_provider.model_name,
        AIKnowledgeChunk.embedding_dim == dim,
    ]
    if collection_id is not None:
        filters.append(AIKnowledgeSource.collection_id == collection_id)

    bind = session.get_bind()
    scored: list[RAGRetrievedChunkRead] = []
    candidate_count = 0
    mode = "pgvector_hybrid" if bind.dialect.name == "postgresql" else "sqlite_hybrid"

    if bind.dialect.name == "postgresql":
        raw_distance = AIKnowledgeChunk.embedding.cosine_distance(query_vec)
        # Guard mixed-dimension rows inside CASE so pgvector never compares mismatched dims.
        distance_col = case(
            (
                and_(
                    AIKnowledgeChunk.organization_id == tenant.organization_id,
                    AIKnowledgeChunk.embedding_dim == dim,
                ),
                raw_distance,
            ),
            else_=None,
        ).label("distance")
        fts_vec = func.to_tsvector("english", AIKnowledgeChunk.content)
        fts_query = func.plainto_tsquery("english", clean_query)
        fts_rank_col = func.ts_rank_cd(fts_vec, fts_query).label("fts_rank")
        stmt = (
            select(
                AIKnowledgeChunk,
                AIKnowledgeSource.title.label("doc_title"),
                AIKnowledgeCollection.name.label("coll_name"),
                distance_col,
                fts_rank_col,
            )
            .join(AIKnowledgeSource, AIKnowledgeChunk.source_id == AIKnowledgeSource.id)
            .outerjoin(
                AIKnowledgeCollection,
                AIKnowledgeSource.collection_id == AIKnowledgeCollection.id,
            )
            .where(*filters, distance_col.is_not(None), (1.0 - distance_col) >= threshold)
            .order_by(distance_col.asc())
            .limit(max(k * 3, 15))
        )
        rows = (await session.execute(stmt)).all()
        candidate_count = len(rows)
        for row in rows:
            ch = row[0]
            doc_title = str(row.doc_title)
            sim = max(0.0, 1.0 - float(row.distance))
            fts_val = min(1.0, float(row.fts_rank or 0.0))
            lex_val = _lexical_overlap_score(
                clean_query, content=ch.content, heading=ch.heading, title=doc_title
            )
            lexical = max(fts_val, lex_val)
            combined = round((0.78 * sim) + (0.22 * lexical), 4)
            scored.append(
                RAGRetrievedChunkRead(
                    chunk_id=ch.id,
                    source_id=ch.source_id,
                    document_title=doc_title,
                    collection_name=row.coll_name,
                    heading=ch.heading,
                    page_number=ch.page_number,
                    similarity=round(sim, 4),
                    lexical_score=round(lexical, 4),
                    combined_score=combined,
                    content=ch.content,
                )
            )
    else:
        stmt = (
            select(
                AIKnowledgeChunk,
                AIKnowledgeSource.title.label("doc_title"),
                AIKnowledgeCollection.name.label("coll_name"),
            )
            .join(AIKnowledgeSource, AIKnowledgeChunk.source_id == AIKnowledgeSource.id)
            .outerjoin(
                AIKnowledgeCollection,
                AIKnowledgeSource.collection_id == AIKnowledgeCollection.id,
            )
            .where(*filters)
        )
        rows = (await session.execute(stmt)).all()
        for chunk, doc_title, coll_name in rows:
            if not chunk.embedding:
                continue
            sim = _cosine_similarity(query_vec, list(chunk.embedding))
            if sim >= threshold:
                candidate_count += 1
                lex_val = _lexical_overlap_score(
                    clean_query,
                    content=chunk.content,
                    heading=chunk.heading,
                    title=str(doc_title),
                )
                combined = round((0.78 * sim) + (0.22 * lex_val), 4)
                scored.append(
                    RAGRetrievedChunkRead(
                        chunk_id=chunk.id,
                        source_id=chunk.source_id,
                        document_title=str(doc_title),
                        collection_name=coll_name,
                        heading=chunk.heading,
                        page_number=chunk.page_number,
                        similarity=round(sim, 4),
                        lexical_score=lex_val,
                        combined_score=combined,
                        content=chunk.content,
                    )
                )

    scored.sort(key=lambda item: (item.combined_score, item.similarity), reverse=True)
    final_hits = _deduplicate_hits(scored, k)
    total_ms = int((time.perf_counter() - t_start) * 1000)
    return RAGSearchDiagnosticsResponse(
        chunks=final_hits,
        diagnostics=RAGSearchDiagnosticsRead(
            query_ms=total_ms,
            mode=mode,
            embedding_configured=True,
            embedding_model=embedding_provider.model_name,
            candidate_count=candidate_count,
            returned_count=len(final_hits),
            stale_model_sources_count=stale_count,
        ),
    )


async def retrieve_authorized_chunks(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    query_text: str,
    embedding_provider: EmbeddingProvider,
    settings: Settings,
    collection_id: uuid.UUID | None = None,
    top_k: int | None = None,
    min_similarity: float | None = None,
) -> list[RAGRetrievedChunkRead]:
    """Perform semantic + lexical retrieval enforcing tenant + RBAC permissions inside SQL."""
    result = await search_rag_with_diagnostics(
        session,
        tenant=tenant,
        query_text=query_text,
        embedding_provider=embedding_provider,
        settings=settings,
        collection_id=collection_id,
        top_k=top_k,
        min_similarity=min_similarity,
    )
    return result.chunks
