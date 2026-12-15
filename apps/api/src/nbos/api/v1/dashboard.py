"""Cross-module dashboard analytics router."""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import require_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.dashboard import DashboardSummaryRead
from nbos.services.dashboard_service import get_dashboard_summary

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/dashboard",
    tags=["Dashboard"],
)


@router.get("/summary", response_model=DashboardSummaryRead)
async def dashboard_summary_endpoint(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    tenant: TenantContext = Depends(require_permission("org.read")),
    session: AsyncSession = Depends(get_db_session),
) -> DashboardSummaryRead:
    return await get_dashboard_summary(
        session,
        tenant=tenant,
        date_from=date_from,
        date_to=date_to,
    )
