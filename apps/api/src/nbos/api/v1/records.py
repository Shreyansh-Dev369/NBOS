"""Tenant-isolated & module-gated operational business records endpoints."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, get_tenant_context
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.common import PaginatedResponse
from nbos.schemas.platform import (
    BusinessRecordCreate,
    BusinessRecordRead,
    BusinessRecordUpdate,
)
from nbos.services.record_service import (
    create_record,
    get_record,
    list_records,
    update_record,
)

router = APIRouter(prefix="/api/v1/organizations/{org_id}/records", tags=["Business Records"])


@router.get("", response_model=PaginatedResponse[BusinessRecordRead])
async def list_records_endpoint(
    module_code: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(get_tenant_context),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[BusinessRecordRead]:
    rows, total = await list_records(
        session,
        tenant=tenant,
        module_code=module_code,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(
        items=[BusinessRecordRead.model_validate(r, from_attributes=True) for r in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=BusinessRecordRead, status_code=status.HTTP_201_CREATED)
async def create_record_endpoint(
    payload: BusinessRecordCreate,
    request: Request,
    tenant: TenantContext = Depends(get_tenant_context),
    session: AsyncSession = Depends(get_db_session),
) -> BusinessRecordRead:
    record = await create_record(
        session,
        tenant=tenant,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return BusinessRecordRead.model_validate(record, from_attributes=True)


@router.get("/{record_id}", response_model=BusinessRecordRead)
async def get_record_endpoint(
    record_id: uuid.UUID,
    tenant: TenantContext = Depends(get_tenant_context),
    session: AsyncSession = Depends(get_db_session),
) -> BusinessRecordRead:
    record = await get_record(session, tenant=tenant, record_id=record_id)
    return BusinessRecordRead.model_validate(record, from_attributes=True)


@router.patch("/{record_id}", response_model=BusinessRecordRead)
async def update_record_endpoint(
    record_id: uuid.UUID,
    payload: BusinessRecordUpdate,
    request: Request,
    tenant: TenantContext = Depends(get_tenant_context),
    session: AsyncSession = Depends(get_db_session),
) -> BusinessRecordRead:
    record = await update_record(
        session,
        tenant=tenant,
        record_id=record_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return BusinessRecordRead.model_validate(record, from_attributes=True)
