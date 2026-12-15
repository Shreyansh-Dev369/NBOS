"""RAG knowledge collections, secure ingestion, pgvector indexing, and permission-aware search."""

from __future__ import annotations

import math
import time
import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, or_, select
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
from nbos.core.config import Settings
from nbos.core.errors import (
    AppError,
    AuthorizationError,
    ConflictError,
    NotFoundError,
    ValidationError,
)
from nbos.db.models import (
    AIKnowledgeChunk,
    AIKnowledgeCollection,
    AIKnowledgeSource,
)
from nbos.db.repository import TenantContext
from nbos.domain.permissions import VALID_PERMISSION_CODES
from nbos.schemas.ai import (
    AIKnowledgeChunkRead,
    AIKnowledgeCollectionCreate,
    AIKnowledgeSourceDetailRead,
    AIKnowledgeSourceRead,
    RAGRetrievedChunkRead,
)
from nbos.services.ai_usage_service import enforce_tenant_ai_quota, record_ai_execution
from nbos.services.audit_service import record_audit_event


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


async def _index_chunks_for_source(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    source: AIKnowledgeSource,
    chunk_drafts: list[DocumentChunkDraft],
    embedding_provider: EmbeddingProvider,
) -> None:
    """Idempotently replace chunks for `source` and generate embeddings when configured."""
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

    await enforce_tenant_ai_quota(
        session,
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
    )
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
    except DocumentExtractionError as exc:
        source.status = "failed"
        source.error_message = str(exc)
        source.chunk_count = 0

    await record_audit_event(
        session,
        action="ai.knowledge.upload",
        entity_type="ai_knowledge_source",
        entity_id=str(source.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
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
            )
        )
    ).scalar_one_or_none()
    if source is None:
        raise NotFoundError("Knowledge document was not found.")
    if source.required_permission not in tenant.permissions or (
        source.collection is not None
        and source.collection.required_permission not in tenant.permissions
    ):
        raise AuthorizationError("You do not have access to this knowledge document.")

    base = _source_to_read(source)
    return AIKnowledgeSourceDetailRead(
        **base.model_dump(),
        extracted_text_preview=source.extracted_text[:4000],
        chunks=[
            AIKnowledgeChunkRead.model_validate(c, from_attributes=True)
            for c in source.chunks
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
            select(AIKnowledgeSource).where(
                AIKnowledgeSource.id == source_id,
                AIKnowledgeSource.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if source is None:
        raise NotFoundError("Knowledge document was not found.")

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
    """Perform semantic similarity retrieval enforcing tenant + RBAC permissions inside SQL."""
    clean_query = query_text.strip()
    if not clean_query:
        return []
    if isinstance(embedding_provider, UnconfiguredEmbeddingProvider):
        return []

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
        return []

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

    k = top_k or settings.ai_rag_top_k
    threshold = min_similarity if min_similarity is not None else settings.ai_rag_min_similarity
    perms = tuple(tenant.permissions) or ("__none__",)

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
    if bind.dialect.name == "postgresql":
        distance_col = AIKnowledgeChunk.embedding.cosine_distance(query_vec).label("distance")
        stmt = (
            select(
                AIKnowledgeChunk,
                AIKnowledgeSource.title.label("doc_title"),
                AIKnowledgeCollection.name.label("coll_name"),
                distance_col,
            )
            .join(AIKnowledgeSource, AIKnowledgeChunk.source_id == AIKnowledgeSource.id)
            .outerjoin(
                AIKnowledgeCollection,
                AIKnowledgeSource.collection_id == AIKnowledgeCollection.id,
            )
            .where(*filters, (1.0 - distance_col) >= threshold)
            .order_by(distance_col.asc())
            .limit(k)
        )
        rows = (await session.execute(stmt)).all()
        return [
            RAGRetrievedChunkRead(
                chunk_id=row[0].id,
                source_id=row[0].source_id,
                document_title=str(row.doc_title),
                collection_name=row.coll_name,
                heading=row[0].heading,
                page_number=row[0].page_number,
                similarity=round(max(0.0, 1.0 - float(row.distance)), 4),
                content=row[0].content,
            )
            for row in rows
        ]

    # Isolated unit-test SQLite path: same SQL permission predicates, Python cosine similarity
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
    scored: list[tuple[float, RAGRetrievedChunkRead]] = []
    for chunk, doc_title, coll_name in rows:
        if not chunk.embedding:
            continue
        sim = _cosine_similarity(query_vec, list(chunk.embedding))
        if sim >= threshold:
            scored.append(
                (
                    sim,
                    RAGRetrievedChunkRead(
                        chunk_id=chunk.id,
                        source_id=chunk.source_id,
                        document_title=str(doc_title),
                        collection_name=coll_name,
                        heading=chunk.heading,
                        page_number=chunk.page_number,
                        similarity=round(sim, 4),
                        content=chunk.content,
                    ),
                )
            )
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [item for _, item in scored[:k]]
