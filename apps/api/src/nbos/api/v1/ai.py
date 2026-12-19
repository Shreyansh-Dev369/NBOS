"""AI Intelligence REST API: status, RAG collections/documents/search, assistant, actions, usage."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.ai.providers.base import EmbeddingProvider, LLMProvider
from nbos.ai.registry import (
    get_embedding_provider,
    get_llm_provider,
    list_tenant_model_registry,
    upsert_tenant_model_config,
)
from nbos.ai.tool_registry import describe_tools_for_tenant
from nbos.api.dependencies import get_client_ip, require_module, require_permission
from nbos.core.config import Settings, get_settings
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.ai import (
    AIActionDecisionRequest,
    AIActionProposalCreate,
    AIActionProposalRead,
    AIAgentRunRead,
    AIAgentRunRequest,
    AIAgentSpecRead,
    AIAssistantChatRequest,
    AIAssistantChatResponse,
    AIConversationDetailRead,
    AIConversationRead,
    AIExecutionRead,
    AIKnowledgeBusinessSyncCreate,
    AIKnowledgeCollectionCreate,
    AIKnowledgeCollectionRead,
    AIKnowledgeCollectionUpdate,
    AIKnowledgeSourceCreate,
    AIKnowledgeSourceDetailRead,
    AIKnowledgeSourceRead,
    AIKnowledgeSourceUpdate,
    AIKnowledgeURLIngestCreate,
    AIModelConfigRead,
    AIModelConfigUpsert,
    AIProviderStatusRead,
    AITenantPolicyRead,
    AITenantPolicyUpdate,
    AIToolSpecRead,
    AIUsageSummaryRead,
    AIWorkflowCreate,
    AIWorkflowRead,
    AIWorkflowRunRead,
    AIWorkflowSuggestRequest,
    AIWorkflowSuggestResponse,
    AIWorkflowTestRequest,
    AIWorkflowUpdate,
    RAGRetrievedChunkRead,
    RAGSearchDiagnosticsResponse,
    RAGSearchRequest,
)
from nbos.services.ai_action_service import (
    approve_and_execute_action,
    create_action_proposal,
    list_action_proposals,
    reject_action_proposal,
)
from nbos.services.ai_agent_service import (
    get_agent_run_detail,
    list_agent_runs,
    list_agent_specs,
    run_specialist_agent,
)
from nbos.services.ai_assistant_service import (
    delete_conversation,
    get_conversation_detail,
    list_conversations,
    prepare_and_stream_chat,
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
    delete_collection,
    delete_knowledge_source,
    get_knowledge_source_detail,
    ingest_url_source,
    list_collections,
    reprocess_knowledge_source,
    retrieve_authorized_chunks,
    search_rag_with_diagnostics,
    sync_business_record_to_knowledge,
    update_collection,
    update_knowledge_source,
    upload_and_ingest_document,
)
from nbos.services.workflow_service import (
    create_workflow,
    delete_workflow,
    list_workflow_runs,
    list_workflows,
    retry_workflow_run,
    suggest_workflow_from_goal,
    test_run_workflow,
    update_workflow,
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


@router.post("/rag/search/diagnostics", response_model=RAGSearchDiagnosticsResponse)
async def search_rag_diagnostics_endpoint(
    payload: RAGSearchRequest,
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
    embedding_provider: EmbeddingProvider = Depends(get_embedding_provider),
    settings: Settings = Depends(get_settings),
) -> RAGSearchDiagnosticsResponse:
    res = await search_rag_with_diagnostics(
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
    return res


@router.patch("/collections/{collection_id}", response_model=AIKnowledgeCollectionRead)
async def update_collection_endpoint(
    collection_id: uuid.UUID,
    payload: AIKnowledgeCollectionUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.knowledge.write")),
    session: AsyncSession = Depends(get_db_session),
) -> AIKnowledgeCollectionRead:
    coll = await update_collection(
        session,
        tenant=tenant,
        collection_id=collection_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return AIKnowledgeCollectionRead.model_validate(coll, from_attributes=True)


@router.delete("/collections/{collection_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_collection_endpoint(
    collection_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.knowledge.write")),
    session: AsyncSession = Depends(get_db_session),
) -> None:
    await delete_collection(
        session,
        tenant=tenant,
        collection_id=collection_id,
        ip_address=get_client_ip(request),
    )


@router.patch("/knowledge/{source_id}", response_model=AIKnowledgeSourceRead)
async def update_knowledge_source_endpoint(
    source_id: uuid.UUID,
    payload: AIKnowledgeSourceUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.knowledge.write")),
    session: AsyncSession = Depends(get_db_session),
    embedding_provider: EmbeddingProvider = Depends(get_embedding_provider),
    settings: Settings = Depends(get_settings),
) -> AIKnowledgeSourceRead:
    return await update_knowledge_source(
        session,
        tenant=tenant,
        source_id=source_id,
        payload=payload,
        embedding_provider=embedding_provider,
        settings=settings,
        ip_address=get_client_ip(request),
    )


@router.post(
    "/knowledge/url",
    response_model=AIKnowledgeSourceRead,
    status_code=status.HTTP_201_CREATED,
)
async def ingest_url_knowledge_endpoint(
    payload: AIKnowledgeURLIngestCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.knowledge.write")),
    session: AsyncSession = Depends(get_db_session),
    embedding_provider: EmbeddingProvider = Depends(get_embedding_provider),
    settings: Settings = Depends(get_settings),
) -> AIKnowledgeSourceRead:
    return await ingest_url_source(
        session,
        tenant=tenant,
        payload=payload,
        embedding_provider=embedding_provider,
        settings=settings,
        ip_address=get_client_ip(request),
    )


@router.post(
    "/knowledge/sync-record",
    response_model=AIKnowledgeSourceRead,
    status_code=status.HTTP_201_CREATED,
)
async def sync_business_record_knowledge_endpoint(
    payload: AIKnowledgeBusinessSyncCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.knowledge.write")),
    session: AsyncSession = Depends(get_db_session),
    embedding_provider: EmbeddingProvider = Depends(get_embedding_provider),
    settings: Settings = Depends(get_settings),
) -> AIKnowledgeSourceRead:
    return await sync_business_record_to_knowledge(
        session,
        tenant=tenant,
        payload=payload,
        embedding_provider=embedding_provider,
        settings=settings,
        ip_address=get_client_ip(request),
    )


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
    event_iter = await prepare_and_stream_chat(
        session,
        tenant=tenant,
        payload=payload,
        llm_provider=llm_provider,
        embedding_provider=embedding_provider,
        settings=settings,
        ip_address=get_client_ip(request),
    )
    return StreamingResponse(
        event_iter,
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
    tenant: TenantContext = Depends(require_permission("ai.manage")),
    session: AsyncSession = Depends(get_db_session),
) -> AITenantPolicyRead:
    return await update_tenant_ai_policy(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


# ---- Model Registry, Internal Tool Registry & Controlled Specialist Agents ----


@router.get("/models", response_model=list[AIModelConfigRead])
async def list_models_endpoint(
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> list[AIModelConfigRead]:
    rows = await list_tenant_model_registry(
        session, organization_id=tenant.organization_id, settings=settings
    )
    return [AIModelConfigRead(**row.__dict__) for row in rows]


@router.put("/models", response_model=AIModelConfigRead)
async def upsert_model_endpoint(
    payload: AIModelConfigUpsert,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.manage")),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> AIModelConfigRead:
    row = await upsert_tenant_model_config(
        session,
        tenant=tenant,
        provider=payload.provider,
        model_id=payload.model_id,
        capability=payload.capability,
        display_name=payload.display_name,
        context_window=payload.context_window,
        supports_streaming=payload.supports_streaming,
        supports_tools=payload.supports_tools,
        embedding_dim=payload.embedding_dim,
        input_cost_per_1m=payload.input_cost_per_1m,
        output_cost_per_1m=payload.output_cost_per_1m,
        is_enabled=payload.is_enabled,
        is_default=payload.is_default,
        notes=payload.notes,
        settings=settings,
        ip_address=get_client_ip(request),
    )
    return AIModelConfigRead(**row.__dict__)


@router.get("/tools", response_model=list[AIToolSpecRead])
async def list_tools_endpoint(
    tenant: TenantContext = Depends(require_permission("ai.use")),
) -> list[AIToolSpecRead]:
    return [AIToolSpecRead(**t) for t in describe_tools_for_tenant(tenant)]


@router.get("/agents", response_model=list[AIAgentSpecRead])
async def list_agents_endpoint(
    tenant: TenantContext = Depends(require_permission("ai.use")),
) -> list[AIAgentSpecRead]:
    return [AIAgentSpecRead(**a) for a in list_agent_specs(tenant)]


@router.post("/agents/{agent_code}/run", response_model=AIAgentRunRead)
async def run_agent_endpoint(
    agent_code: str,
    payload: AIAgentRunRequest,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
    llm_provider: LLMProvider = Depends(get_llm_provider),
    embedding_provider: EmbeddingProvider = Depends(get_embedding_provider),
    settings: Settings = Depends(get_settings),
) -> AIAgentRunRead:
    return await run_specialist_agent(
        session,
        tenant=tenant,
        agent_code=agent_code,
        payload=payload,
        llm_provider=llm_provider,
        embedding_provider=embedding_provider,
        settings=settings,
        ip_address=get_client_ip(request),
    )


@router.get("/agent-runs", response_model=list[AIAgentRunRead])
async def list_agent_runs_endpoint(
    agent_code: str | None = Query(default=None),
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
) -> list[AIAgentRunRead]:
    return await list_agent_runs(session, tenant=tenant, agent_code=agent_code)


@router.get("/agent-runs/{run_id}", response_model=AIAgentRunRead)
async def get_agent_run_detail_endpoint(
    run_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
) -> AIAgentRunRead:
    return await get_agent_run_detail(session, tenant=tenant, run_id=run_id)


# ---- Event-Driven Workflow Automation Engine ----


@router.get("/workflows", response_model=list[AIWorkflowRead])
async def list_workflows_endpoint(
    tenant: TenantContext = Depends(require_permission("ai.workflows.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[AIWorkflowRead]:
    return await list_workflows(session, tenant=tenant)


@router.post("/workflows", response_model=AIWorkflowRead, status_code=status.HTTP_201_CREATED)
async def create_workflow_endpoint(
    payload: AIWorkflowCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.workflows.manage")),
    session: AsyncSession = Depends(get_db_session),
) -> AIWorkflowRead:
    return await create_workflow(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.post("/workflows/suggest", response_model=AIWorkflowSuggestResponse)
async def suggest_workflow_endpoint(
    payload: AIWorkflowSuggestRequest,
    tenant: TenantContext = Depends(require_permission("ai.workflows.manage")),
    session: AsyncSession = Depends(get_db_session),
    llm_provider: LLMProvider = Depends(get_llm_provider),
    settings: Settings = Depends(get_settings),
) -> AIWorkflowSuggestResponse:
    return await suggest_workflow_from_goal(
        session,
        tenant=tenant,
        goal=payload.goal,
        llm_provider=llm_provider,
        settings=settings,
    )


@router.get("/workflows/runs", response_model=list[AIWorkflowRunRead])
async def list_workflow_runs_endpoint(
    workflow_id: uuid.UUID | None = Query(default=None),
    tenant: TenantContext = Depends(require_permission("ai.workflows.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[AIWorkflowRunRead]:
    return await list_workflow_runs(session, tenant=tenant, workflow_id=workflow_id)


@router.patch("/workflows/{workflow_id}", response_model=AIWorkflowRead)
async def update_workflow_endpoint(
    workflow_id: uuid.UUID,
    payload: AIWorkflowUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.workflows.manage")),
    session: AsyncSession = Depends(get_db_session),
) -> AIWorkflowRead:
    return await update_workflow(
        session,
        tenant=tenant,
        workflow_id=workflow_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.delete("/workflows/{workflow_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_workflow_endpoint(
    workflow_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.workflows.manage")),
    session: AsyncSession = Depends(get_db_session),
) -> None:
    await delete_workflow(
        session, tenant=tenant, workflow_id=workflow_id, ip_address=get_client_ip(request)
    )


@router.post("/workflows/{workflow_id}/test", response_model=AIWorkflowRunRead)
async def test_workflow_endpoint(
    workflow_id: uuid.UUID,
    payload: AIWorkflowTestRequest,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.workflows.manage")),
    session: AsyncSession = Depends(get_db_session),
    llm_provider: LLMProvider = Depends(get_llm_provider),
    settings: Settings = Depends(get_settings),
) -> AIWorkflowRunRead:
    return await test_run_workflow(
        session,
        tenant=tenant,
        workflow_id=workflow_id,
        payload=payload,
        llm_provider=llm_provider,
        settings=settings,
        ip_address=get_client_ip(request),
    )


@router.post("/workflows/runs/{run_id}/retry", response_model=AIWorkflowRunRead)
async def retry_workflow_run_endpoint(
    run_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("ai.workflows.manage")),
    session: AsyncSession = Depends(get_db_session),
    llm_provider: LLMProvider = Depends(get_llm_provider),
    settings: Settings = Depends(get_settings),
) -> AIWorkflowRunRead:
    return await retry_workflow_run(
        session,
        tenant=tenant,
        run_id=run_id,
        llm_provider=llm_provider,
        settings=settings,
        ip_address=get_client_ip(request),
    )
