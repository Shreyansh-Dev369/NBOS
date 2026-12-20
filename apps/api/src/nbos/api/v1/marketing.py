"""Marketing Management API router."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_module_and_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.marketing_helpdesk import (
    MarketingActivityCreate,
    MarketingActivityRead,
    MarketingAttributionCreate,
    MarketingAttributionRead,
    MarketingCampaignCreate,
    MarketingCampaignRead,
    MarketingCampaignUpdate,
    MarketingExpenseCreate,
    MarketingExpenseRead,
    MarketingSegmentCreate,
    MarketingSegmentRead,
    MarketingSummaryRead,
)
from nbos.services.marketing_helpdesk_service import (
    attribute_lead_to_campaign,
    create_campaign,
    create_campaign_activity,
    create_campaign_expense,
    create_segment,
    get_marketing_summary,
    list_attributions,
    list_campaign_activities,
    list_campaign_expenses,
    list_campaigns,
    list_segments,
    update_campaign,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/marketing",
    tags=["Marketing"],
)


@router.get("/summary", response_model=MarketingSummaryRead)
async def marketing_summary_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("marketing", "marketing.read")),
    session: AsyncSession = Depends(get_db_session),
) -> MarketingSummaryRead:
    return await get_marketing_summary(session, tenant=tenant)


@router.get("/campaigns", response_model=list[MarketingCampaignRead])
async def list_campaigns_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("marketing", "marketing.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[MarketingCampaignRead]:
    return await list_campaigns(session, tenant=tenant)


@router.post(
    "/campaigns", response_model=MarketingCampaignRead, status_code=status.HTTP_201_CREATED
)
async def create_campaign_endpoint(
    payload: MarketingCampaignCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("marketing", "marketing.write")),
    session: AsyncSession = Depends(get_db_session),
) -> MarketingCampaignRead:
    return await create_campaign(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.patch("/campaigns/{campaign_id}", response_model=MarketingCampaignRead)
async def update_campaign_endpoint(
    campaign_id: uuid.UUID,
    payload: MarketingCampaignUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("marketing", "marketing.write")),
    session: AsyncSession = Depends(get_db_session),
) -> MarketingCampaignRead:
    return await update_campaign(
        session,
        tenant=tenant,
        campaign_id=campaign_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.get("/segments", response_model=list[MarketingSegmentRead])
async def list_segments_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("marketing", "marketing.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[MarketingSegmentRead]:
    rows = await list_segments(session, tenant=tenant)
    return [MarketingSegmentRead.model_validate(r, from_attributes=True) for r in rows]


@router.post(
    "/segments", response_model=MarketingSegmentRead, status_code=status.HTTP_201_CREATED
)
async def create_segment_endpoint(
    payload: MarketingSegmentCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("marketing", "marketing.write")),
    session: AsyncSession = Depends(get_db_session),
) -> MarketingSegmentRead:
    s = await create_segment(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return MarketingSegmentRead.model_validate(s, from_attributes=True)


@router.get("/activities", response_model=list[MarketingActivityRead])
async def list_activities_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("marketing", "marketing.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[MarketingActivityRead]:
    return await list_campaign_activities(session, tenant=tenant)


@router.post(
    "/activities", response_model=MarketingActivityRead, status_code=status.HTTP_201_CREATED
)
async def create_activity_endpoint(
    payload: MarketingActivityCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("marketing", "marketing.write")),
    session: AsyncSession = Depends(get_db_session),
) -> MarketingActivityRead:
    return await create_campaign_activity(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/expenses", response_model=list[MarketingExpenseRead])
async def list_expenses_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("marketing", "marketing.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[MarketingExpenseRead]:
    return await list_campaign_expenses(session, tenant=tenant)


@router.post(
    "/expenses", response_model=MarketingExpenseRead, status_code=status.HTTP_201_CREATED
)
async def create_expense_endpoint(
    payload: MarketingExpenseCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("marketing", "marketing.write")),
    session: AsyncSession = Depends(get_db_session),
) -> MarketingExpenseRead:
    return await create_campaign_expense(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/attributions", response_model=list[MarketingAttributionRead])
async def list_attributions_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("marketing", "marketing.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[MarketingAttributionRead]:
    return await list_attributions(session, tenant=tenant)


@router.post(
    "/attributions", response_model=MarketingAttributionRead, status_code=status.HTTP_201_CREATED
)
async def create_attribution_endpoint(
    payload: MarketingAttributionCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("marketing", "marketing.write")),
    session: AsyncSession = Depends(get_db_session),
) -> MarketingAttributionRead:
    return await attribute_lead_to_campaign(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
