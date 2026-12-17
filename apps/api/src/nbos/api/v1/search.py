"""Global workspace entity search router."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import require_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.search import GlobalSearchResponse
from nbos.services.search_service import global_workspace_search

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/search",
    tags=["Search"],
)


@router.get("", response_model=GlobalSearchResponse)
async def global_search_endpoint(
    q: str = Query(default="", max_length=120),
    limit: int = Query(default=5, ge=1, le=15),
    tenant: TenantContext = Depends(require_permission("org.read")),
    session: AsyncSession = Depends(get_db_session),
) -> GlobalSearchResponse:
    return await global_workspace_search(
        session,
        tenant=tenant,
        query=q,
        limit_per_group=limit,
    )
