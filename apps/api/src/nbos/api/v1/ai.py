"""AI Intelligence REST API: status, RAG collections/documents/search, assistant, actions, usage."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.ai.providers.base import EmbeddingProvider, LLMProvider
from nbos.ai.registry import get_embedding_provider, get_llm_provider
from nbos.api.dependencies import get_client_ip, require_module, require_permission
from nbos.core.config import Settings, get_settings
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.ai import (
    AIActionDecisionRequest,
    AIActionProposalCreate,
    AIActionProposalRead,
    AIAssistantChatRequest,
    AIAssistantChatResponse,
    AIConversationDetailRead,
    AIConversationRead,
    AIExecutionRead,
    AIKnowledgeCollectionCreate,
    AIKnowledgeCollectionRead,
    AIKnowledgeSourceCreate,
    AIKnowledgeSourceDetailRead,
    AIKnowledgeSourceRead,
    AIProviderStatusRead,
    AITenantPolicyRead,
    AITenantPolicyUpdate,
    AIUsageSummaryRead,
    RAGRetrievedChunkRead,
    RAGSearchRequest,
)
from nbos.services.ai_action_service import (
    approve_and_execute_action,
    create_action_proposal,
    list_action_proposals,
    reject_action_proposal,
)
from nbos.services.ai_assistant_service import (
    delete_conversation,
    get_conversation_detail,
    iter_chat_sse_events,
    list_conversations,
    send_chat_message,
)
from nbos.services.ai_service import (
    get_ai_status,
    list_ai_executions,
    list_knowledge_sources,
    register_knowledge_source,
)
from nbos.services.ai_usage_service import (
    get_ai_usage_summary,
    update_tenant_ai_policy,
)
from nbos.services.rag_service import (
    create_collection,
    delete_knowledge_source,
    get_knowledge_source_detail,
    list_collections,
    reprocess_knowledge_source,
    retrieve_authorized_chunks,
    upload_and_ingest_document,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/ai",
    tags=["AI Intelligence"],
    dependencies=[Depends(require_module("ai_assistant"))],
)


@router.get("/status", response_model=AIProviderStatusRead)
async def ai_status_endpoint(
    _tenant: TenantContext = Depends(require_permission("ai.use")),
    settings: Settings = Depends(get_settings),
) -> AIProviderStatusRead:
    st = get_ai_status(settings)
    return AIProviderStatusRead(
        configured=st.configured,
        llm_provider=st.llm_provider,
        llm_model=st.llm_model,
        embedding_configured=st.embedding_configured,
        embedding_provider=st.embedding_provider,
        embedding_model=st.embedding_model,
        message=st.message,
    )


# ---- Knowledge Collections & Documents ----


@router.get("/collections", response_model=list[AIKnowledgeCollectionRead])
async def list_collections_endpoint(
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
) -> list[AIKnowledgeCollectionRead]:
    rows = await list_collections(session, tenant=tenant)
    return [AIKnowledgeCollectionRead.model_validate(r, from_attributes=True) for r in rows]


@router.post(
    "/collections",
    response_model=AIKnowledgeCollectionRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_collection_endpoint(
    payload: AIKnowledgeCollectionCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.knowledge.write")),
    session: AsyncSession = Depends(get_db_session),
) -> AIKnowledgeCollectionRead:
    coll = await create_collection(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return AIKnowledgeCollectionRead.model_validate(coll, from_attributes=True)


@router.get("/knowledge", response_model=list[AIKnowledgeSourceRead])
async def list_knowledge_sources_endpoint(
    collection_id: uuid.UUID | None = Query(default=None),
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
) -> list[AIKnowledgeSourceRead]:
    return await list_knowledge_sources(session, tenant=tenant, collection_id=collection_id)


@router.post(
    "/knowledge",
    response_model=AIKnowledgeSourceRead,
    status_code=status.HTTP_201_CREATED,
)
async def register_knowledge_source_endpoint(
    payload: AIKnowledgeSourceCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.knowledge.write")),
    session: AsyncSession = Depends(get_db_session),
    embedding_provider: EmbeddingProvider = Depends(get_embedding_provider),
    settings: Settings = Depends(get_settings),
) -> AIKnowledgeSourceRead:
    return await register_knowledge_source(
        session,
        tenant=tenant,
        payload=payload,
        ip_address=get_client_ip(request),
        embedding_provider=embedding_provider,
        settings=settings,
    )


@router.post(
    "/knowledge/upload",
    response_model=AIKnowledgeSourceRead,
    status_code=status.HTTP_201_CREATED,
)
async def upload_knowledge_document_endpoint(
    request: Request,
    file: UploadFile = File(...),
    title: str | None = Form(default=None),
    collection_id: uuid.UUID | None = Form(default=None),
    required_permission: str = Form(default="ai.use"),
    tenant: TenantContext = Depends(require_permission("ai.knowledge.write")),
    session: AsyncSession = Depends(get_db_session),
    embedding_provider: EmbeddingProvider = Depends(get_embedding_provider),
    settings: Settings = Depends(get_settings),
) -> AIKnowledgeSourceRead:
    raw_bytes = await file.read(settings.ai_max_upload_bytes + 1)
    return await upload_and_ingest_document(
        session,
        tenant=tenant,
        file_bytes=raw_bytes,
        filename=file.filename or "document.txt",
        mime_type=file.content_type or "",
        title=title,
        collection_id=collection_id,
        required_permission=required_permission,
        embedding_provider=embedding_provider,
        settings=settings,
        ip_address=get_client_ip(request),
    )


@router.get("/knowledge/{source_id}", response_model=AIKnowledgeSourceDetailRead)
async def get_knowledge_source_detail_endpoint(
    source_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
) -> AIKnowledgeSourceDetailRead:
    return await get_knowledge_source_detail(session, tenant=tenant, source_id=source_id)


@router.post("/knowledge/{source_id}/reprocess", response_model=AIKnowledgeSourceRead)
async def reprocess_knowledge_source_endpoint(
    source_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.knowledge.write")),
    session: AsyncSession = Depends(get_db_session),
    embedding_provider: EmbeddingProvider = Depends(get_embedding_provider),
    settings: Settings = Depends(get_settings),
) -> AIKnowledgeSourceRead:
    return await reprocess_knowledge_source(
        session,
        tenant=tenant,
        source_id=source_id,
        embedding_provider=embedding_provider,
        settings=settings,
        ip_address=get_client_ip(request),
    )


@router.delete("/knowledge/{source_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_knowledge_source_endpoint(
    source_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.knowledge.write")),
    session: AsyncSession = Depends(get_db_session),
) -> None:
    await delete_knowledge_source(
        session,
        tenant=tenant,
        source_id=source_id,
        ip_address=get_client_ip(request),
    )


@router.post("/rag/search", response_model=list[RAGRetrievedChunkRead])
async def search_rag_endpoint(
    payload: RAGSearchRequest,
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
    embedding_provider: EmbeddingProvider = Depends(get_embedding_provider),
    settings: Settings = Depends(get_settings),
) -> list[RAGRetrievedChunkRead]:
    chunks = await retrieve_authorized_chunks(
        session,
        tenant=tenant,
        query_text=payload.query,
        embedding_provider=embedding_provider,
        settings=settings,
        collection_id=payload.collection_id,
        top_k=payload.top_k,
        min_similarity=payload.min_similarity,
    )
    await session.commit()
    return chunks


# ---- Assistant Conversations & Chat ----


@router.get("/conversations", response_model=list[AIConversationRead])
async def list_conversations_endpoint(
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
) -> list[AIConversationRead]:
    return await list_conversations(session, tenant=tenant)


@router.get("/conversations/{conversation_id}", response_model=AIConversationDetailRead)
async def get_conversation_endpoint(
    conversation_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
) -> AIConversationDetailRead:
    return await get_conversation_detail(
        session, tenant=tenant, conversation_id=conversation_id
    )


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_conversation_endpoint(
    conversation_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
) -> None:
    await delete_conversation(session, tenant=tenant, conversation_id=conversation_id)


@router.post("/assistant/chat", response_model=AIAssistantChatResponse)
async def assistant_chat_endpoint(
    payload: AIAssistantChatRequest,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
    llm_provider: LLMProvider = Depends(get_llm_provider),
    embedding_provider: EmbeddingProvider = Depends(get_embedding_provider),
    settings: Settings = Depends(get_settings),
) -> AIAssistantChatResponse:
    return await send_chat_message(
        session,
        tenant=tenant,
        payload=payload,
        llm_provider=llm_provider,
        embedding_provider=embedding_provider,
        settings=settings,
        ip_address=get_client_ip(request),
    )


@router.post("/assistant/chat/stream")
async def assistant_chat_stream_endpoint(
    payload: AIAssistantChatRequest,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
    llm_provider: LLMProvider = Depends(get_llm_provider),
    embedding_provider: EmbeddingProvider = Depends(get_embedding_provider),
    settings: Settings = Depends(get_settings),
) -> StreamingResponse:
    result = await send_chat_message(
        session,
        tenant=tenant,
        payload=payload,
        llm_provider=llm_provider,
        embedding_provider=embedding_provider,
        settings=settings,
        ip_address=get_client_ip(request),
    )
    return StreamingResponse(
        iter_chat_sse_events(result),
        media_type="text/event-stream",
    )


# ---- Approval-Gated AI Actions ----


@router.get("/actions", response_model=list[AIActionProposalRead])
async def list_actions_endpoint(
    status_filter: str | None = Query(default=None, alias="status"),
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
) -> list[AIActionProposalRead]:
    return await list_action_proposals(session, tenant=tenant, status_filter=status_filter)


@router.post(
    "/actions",
    response_model=AIActionProposalRead,
    status_code=status.HTTP_201_CREATED,
)
async def propose_action_endpoint(
    payload: AIActionProposalCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
) -> AIActionProposalRead:
    return await create_action_proposal(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.post("/actions/{proposal_id}/approve", response_model=AIActionProposalRead)
async def approve_action_endpoint(
    proposal_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.approve")),
    session: AsyncSession = Depends(get_db_session),
) -> AIActionProposalRead:
    return await approve_and_execute_action(
        session,
        tenant=tenant,
        proposal_id=proposal_id,
        ip_address=get_client_ip(request),
    )


@router.post("/actions/{proposal_id}/reject", response_model=AIActionProposalRead)
async def reject_action_endpoint(
    proposal_id: uuid.UUID,
    payload: AIActionDecisionRequest,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.approve")),
    session: AsyncSession = Depends(get_db_session),
) -> AIActionProposalRead:
    return await reject_action_proposal(
        session,
        tenant=tenant,
        proposal_id=proposal_id,
        reason=payload.reason,
        ip_address=get_client_ip(request),
    )


# ---- AI Executions, Usage Analytics & Quota Policy ----


@router.get("/executions", response_model=list[AIExecutionRead])
async def list_ai_executions_endpoint(
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
) -> list[AIExecutionRead]:
    rows = await list_ai_executions(session, tenant=tenant)
    return [AIExecutionRead.model_validate(r, from_attributes=True) for r in rows]


@router.get("/usage", response_model=AIUsageSummaryRead)
async def get_ai_usage_endpoint(
    days: int = Query(default=30, ge=1, le=365),
    tenant: TenantContext = Depends(require_permission("ai.usage.read")),
    session: AsyncSession = Depends(get_db_session),
) -> AIUsageSummaryRead:
    return await get_ai_usage_summary(session, tenant=tenant, days=days)


@router.put("/policy", response_model=AITenantPolicyRead)
async def update_ai_policy_endpoint(
    payload: AITenantPolicyUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.approve")),
    session: AsyncSession = Depends(get_db_session),
) -> AITenantPolicyRead:
    return await update_tenant_ai_policy(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
