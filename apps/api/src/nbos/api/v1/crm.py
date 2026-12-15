"""CRM REST API router integrated with ERP Core customers and Shared Tasks."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_module, require_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.common import PaginatedResponse
from nbos.schemas.crm import (
    CRMAnalyticsSummary,
    CRMCompanyCreate,
    CRMCompanyRead,
    CRMContactCreate,
    CRMContactRead,
    CRMDealCreate,
    CRMDealDetailRead,
    CRMDealRead,
    CRMDealUpdate,
    CRMEntityType,
    CRMFollowUpTaskCreate,
    CRMInteractionCreate,
    CRMInteractionRead,
    CRMLeadConversionResponse,
    CRMLeadCreate,
    CRMLeadDetailRead,
    CRMLeadRead,
    CRMLeadUpdate,
    CRMPipelineRead,
    normalize_crm_entity_type,
)
from nbos.schemas.tasks import TaskRead
from nbos.services.crm_service import (
    add_interaction,
    convert_lead,
    create_company,
    create_contact,
    create_crm_followup_task,
    create_deal,
    create_lead,
    get_crm_analytics,
    get_deal_detail,
    get_default_pipeline,
    get_lead_detail,
    list_companies,
    list_contacts,
    list_deals,
    list_leads,
    update_deal,
    update_lead,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/crm",
    tags=["CRM"],
    dependencies=[Depends(require_module("crm"))],
)


@router.get("/pipeline", response_model=CRMPipelineRead)
async def get_pipeline_endpoint(
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMPipelineRead:
    return await get_default_pipeline(session, tenant=tenant)


@router.get("/analytics", response_model=CRMAnalyticsSummary)
async def crm_analytics_endpoint(
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMAnalyticsSummary:
    return await get_crm_analytics(session, tenant=tenant)


@router.get("/companies", response_model=PaginatedResponse[CRMCompanyRead])
async def list_companies_endpoint(
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[CRMCompanyRead]:
    rows, total = await list_companies(
        session, tenant=tenant, search=search, limit=limit, offset=offset
    )
    return PaginatedResponse(items=rows, total=total, limit=limit, offset=offset)


@router.post("/companies", response_model=CRMCompanyRead, status_code=status.HTTP_201_CREATED)
async def create_company_endpoint(
    payload: CRMCompanyCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMCompanyRead:
    return await create_company(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/contacts", response_model=PaginatedResponse[CRMContactRead])
async def list_contacts_endpoint(
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[CRMContactRead]:
    rows, total = await list_contacts(
        session, tenant=tenant, search=search, limit=limit, offset=offset
    )
    return PaginatedResponse(items=rows, total=total, limit=limit, offset=offset)


@router.post("/contacts", response_model=CRMContactRead, status_code=status.HTTP_201_CREATED)
async def create_contact_endpoint(
    payload: CRMContactCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMContactRead:
    return await create_contact(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/leads", response_model=PaginatedResponse[CRMLeadRead])
async def list_leads_endpoint(
    status_filter: str | None = Query(default=None, alias="status"),
    source: str | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[CRMLeadRead]:
    rows, total = await list_leads(
        session,
        tenant=tenant,
        status=status_filter,
        source=source,
        search=search,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=rows, total=total, limit=limit, offset=offset)


@router.post("/leads", response_model=CRMLeadRead, status_code=status.HTTP_201_CREATED)
async def create_lead_endpoint(
    payload: CRMLeadCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMLeadRead:
    return await create_lead(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/leads/{lead_id}", response_model=CRMLeadDetailRead)
async def get_lead_endpoint(
    lead_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMLeadDetailRead:
    return await get_lead_detail(session, tenant=tenant, lead_id=lead_id)


@router.patch("/leads/{lead_id}", response_model=CRMLeadRead)
async def update_lead_endpoint(
    lead_id: uuid.UUID,
    payload: CRMLeadUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMLeadRead:
    return await update_lead(
        session,
        tenant=tenant,
        lead_id=lead_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.post(
    "/leads/{lead_id}/convert",
    response_model=CRMLeadConversionResponse,
    dependencies=[Depends(require_module("erp_core"))],
)
async def convert_lead_endpoint(
    lead_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMLeadConversionResponse:
    return await convert_lead(
        session,
        tenant=tenant,
        lead_id=lead_id,
        ip_address=get_client_ip(request),
    )


@router.get("/deals", response_model=PaginatedResponse[CRMDealRead])
async def list_deals_endpoint(
    stage_id: uuid.UUID | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[CRMDealRead]:
    rows, total = await list_deals(
        session,
        tenant=tenant,
        stage_id=stage_id,
        status=status_filter,
        search=search,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=rows, total=total, limit=limit, offset=offset)


@router.post("/deals", response_model=CRMDealRead, status_code=status.HTTP_201_CREATED)
async def create_deal_endpoint(
    payload: CRMDealCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMDealRead:
    return await create_deal(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/deals/{deal_id}", response_model=CRMDealDetailRead)
async def get_deal_endpoint(
    deal_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMDealDetailRead:
    return await get_deal_detail(session, tenant=tenant, deal_id=deal_id)


@router.patch("/deals/{deal_id}", response_model=CRMDealRead)
async def update_deal_endpoint(
    deal_id: uuid.UUID,
    payload: CRMDealUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMDealRead:
    return await update_deal(
        session,
        tenant=tenant,
        deal_id=deal_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.post(
    "/{entity_type}/{entity_id}/interactions",
    response_model=CRMInteractionRead,
    status_code=status.HTTP_201_CREATED,
)
async def add_interaction_endpoint(
    entity_type: CRMEntityType,
    entity_id: uuid.UUID,
    payload: CRMInteractionCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMInteractionRead:
    return await add_interaction(
        session,
        tenant=tenant,
        entity_type=normalize_crm_entity_type(entity_type),
        entity_id=entity_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.post(
    "/{entity_type}/{entity_id}/tasks",
    response_model=TaskRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_module("tasks"))],
)
async def create_followup_task_endpoint(
    entity_type: CRMEntityType,
    entity_id: uuid.UUID,
    payload: CRMFollowUpTaskCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> TaskRead:
    return await create_crm_followup_task(
        session,
        tenant=tenant,
        entity_type=normalize_crm_entity_type(entity_type),
        entity_id=entity_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
