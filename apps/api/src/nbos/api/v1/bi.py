"""Advanced Business Intelligence (BI) API router."""

from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import require_module_and_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.services.bi_service import export_bi_csv, get_bi_executive_report

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/bi",
    tags=["Business Intelligence"],
)


@router.get("/overview", response_model=dict[str, object])
async def bi_overview_endpoint(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    tenant: TenantContext = Depends(require_module_and_permission("bi", "bi.read")),
    session: AsyncSession = Depends(get_db_session),
) -> dict[str, object]:
    return await get_bi_executive_report(
        session,
        tenant=tenant,
        date_from=date_from,
        date_to=date_to,
        department_id=department_id,
    )


@router.get("/export")
async def bi_export_csv_endpoint(
    section: str = Query(default="executive"),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    tenant: TenantContext = Depends(require_module_and_permission("bi", "bi.export")),
    session: AsyncSession = Depends(get_db_session),
) -> Response:
    filename, csv_content = await export_bi_csv(
        session,
        tenant=tenant,
        section=section,
        date_from=date_from,
        date_to=date_to,
        department_id=department_id,
    )
    return Response(
        content=csv_content,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )
