"""AI provider status, knowledge source registration, and execution log endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_module, require_permission
from nbos.core.config import Settings, get_settings
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.ai import (
    AIExecutionRead,
    AIKnowledgeSourceCreate,
    AIKnowledgeSourceRead,
    AIProviderStatusRead,
)
from nbos.services.ai_service import (
    get_ai_status,
    list_ai_executions,
    list_knowledge_sources,
    register_knowledge_source,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/ai",
    tags=["AI Foundation"],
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


@router.get("/knowledge", response_model=list[AIKnowledgeSourceRead])
async def list_knowledge_sources_endpoint(
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
) -> list[AIKnowledgeSourceRead]:
    rows = await list_knowledge_sources(session, tenant=tenant)
    return [AIKnowledgeSourceRead.model_validate(r, from_attributes=True) for r in rows]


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
) -> AIKnowledgeSourceRead:
    source = await register_knowledge_source(
        session,
        tenant=tenant,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return AIKnowledgeSourceRead.model_validate(source, from_attributes=True)


@router.get("/executions", response_model=list[AIExecutionRead])
async def list_ai_executions_endpoint(
    tenant: TenantContext = Depends(require_permission("ai.use")),
    session: AsyncSession = Depends(get_db_session),
) -> list[AIExecutionRead]:
    rows = await list_ai_executions(session, tenant=tenant)
    return [AIExecutionRead.model_validate(r, from_attributes=True) for r in rows]
