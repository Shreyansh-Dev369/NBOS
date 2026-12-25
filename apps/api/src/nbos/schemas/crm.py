"""CRM Pydantic request/response schemas."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from nbos.schemas.tasks import TaskPriority, TaskRead

LeadStatus = Literal["new", "contacted", "qualified", "converted", "disqualified"]
LeadSource = Literal["inbound", "website", "referral", "outbound", "partner", "event", "other"]
CRMEntityType = Literal[
    "lead",
    "leads",
    "contact",
    "contacts",
    "company",
    "companies",
    "deal",
    "deals",
]

_ENTITY_SINGULAR = {
    "leads": "lead",
    "contacts": "contact",
    "companies": "company",
    "deals": "deal",
}


def normalize_crm_entity_type(entity_type: str) -> str:
    return _ENTITY_SINGULAR.get(entity_type, entity_type)


InteractionType = Literal["call", "email", "meeting", "note", "follow_up"]


class CRMPipelineStageRead(BaseModel):
    id: uuid.UUID
    pipeline_id: uuid.UUID
    code: str
    name: str
    sort_order: int
    is_won: bool
    is_lost: bool


class CRMPipelineRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    is_default: bool
    stages: list[CRMPipelineStageRead]


class CRMCompanyCreate(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    industry: str = Field(default="", max_length=80)
    website: str = Field(default="", max_length=255)
    email: str = Field(default="", max_length=320)
    phone: str = Field(default="", max_length=48)
    erp_customer_id: uuid.UUID | None = None
    owner_user_id: uuid.UUID | None = None
    notes: str = Field(default="", max_length=4000)


class CRMCompanyUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=180)
    industry: str | None = Field(default=None, max_length=80)
    website: str | None = Field(default=None, max_length=255)
    email: str | None = Field(default=None, max_length=320)
    phone: str | None = Field(default=None, max_length=48)
    erp_customer_id: uuid.UUID | None = None
    owner_user_id: uuid.UUID | None = None
    notes: str | None = Field(default=None, max_length=4000)


class CRMCompanyRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    industry: str
    website: str
    email: str = ""
    phone: str
    erp_customer_id: uuid.UUID | None = None
    owner_user_id: uuid.UUID | None
    owner_name: str | None
    notes: str
    created_at: datetime


class CRMContactCreate(BaseModel):
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(default="", max_length=100)
    email: str = Field(default="", max_length=320)
    phone: str = Field(default="", max_length=48)
    job_title: str = Field(default="", max_length=120)
    company_id: uuid.UUID | None = None
    erp_customer_id: uuid.UUID | None = None
    owner_user_id: uuid.UUID | None = None
    notes: str = Field(default="", max_length=4000)


class CRMContactUpdate(BaseModel):
    first_name: str | None = Field(default=None, min_length=1, max_length=100)
    last_name: str | None = Field(default=None, max_length=100)
    email: str | None = Field(default=None, max_length=320)
    phone: str | None = Field(default=None, max_length=48)
    job_title: str | None = Field(default=None, max_length=120)
    company_id: uuid.UUID | None = None
    erp_customer_id: uuid.UUID | None = None
    owner_user_id: uuid.UUID | None = None
    notes: str | None = Field(default=None, max_length=4000)


class CRMContactRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    company_id: uuid.UUID | None
    company_name: str | None
    erp_customer_id: uuid.UUID | None
    first_name: str
    last_name: str
    email: str
    phone: str
    job_title: str
    owner_user_id: uuid.UUID | None
    owner_name: str | None
    notes: str
    created_at: datetime


class CRMLeadCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=180)
    email: str = Field(default="", max_length=320)
    phone: str = Field(default="", max_length=48)
    company_name: str = Field(default="", max_length=180)
    job_title: str = Field(default="", max_length=120)
    source: LeadSource = "inbound"
    status: Literal["new", "contacted", "qualified"] = "new"
    owner_user_id: uuid.UUID | None = None
    next_follow_up_at: datetime | None = None
    notes: str = Field(default="", max_length=4000)


class CRMLeadUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=180)
    email: str | None = Field(default=None, max_length=320)
    phone: str | None = Field(default=None, max_length=48)
    company_name: str | None = Field(default=None, max_length=180)
    job_title: str | None = Field(default=None, max_length=120)
    source: LeadSource | None = None
    status: LeadStatus | None = None
    owner_user_id: uuid.UUID | None = None
    next_follow_up_at: datetime | None = None
    is_archived: bool | None = None
    notes: str | None = Field(default=None, max_length=4000)


class CRMLeadRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    full_name: str
    email: str
    phone: str
    company_name: str
    job_title: str = ""
    source: str
    status: str
    owner_user_id: uuid.UUID | None
    owner_name: str | None
    notes: str
    next_follow_up_at: datetime | None = None
    last_activity_at: datetime | None = None
    is_archived: bool = False
    converted_at: datetime | None
    converted_contact_id: uuid.UUID | None
    converted_company_id: uuid.UUID | None
    converted_erp_customer_id: uuid.UUID | None
    created_at: datetime
    updated_at: datetime


class CRMLeadConvertRequest(BaseModel):
    existing_company_id: uuid.UUID | None = None
    existing_customer_id: uuid.UUID | None = None
    create_deal: bool = False
    deal_title: str | None = Field(default=None, min_length=2, max_length=200)
    deal_value: Decimal = Field(
        default=Decimal("0.00"), ge=Decimal("0.00"), max_digits=14, decimal_places=2
    )
    deal_stage_id: uuid.UUID | None = None


class CRMDealCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    pipeline_id: uuid.UUID | None = None
    stage_id: uuid.UUID | None = None
    company_id: uuid.UUID | None = None
    contact_id: uuid.UUID | None = None
    erp_customer_id: uuid.UUID | None = None
    product_id: uuid.UUID | None = None
    warehouse_id: uuid.UUID | None = None
    product_quantity: Decimal | None = Field(
        default=None, gt=Decimal("0"), max_digits=14, decimal_places=3
    )
    auto_reserve_on_win: bool = False
    owner_user_id: uuid.UUID | None = None
    value_amount: Decimal = Field(
        default=Decimal("0.00"), ge=Decimal("0.00"), max_digits=14, decimal_places=2
    )
    currency: str = Field(default="USD", pattern=r"^[A-Z]{3}$")
    probability: int | None = Field(default=None, ge=0, le=100)
    expected_close_date: date | None = None
    notes: str = Field(default="", max_length=4000)


class CRMDealUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    stage_id: uuid.UUID | None = None
    company_id: uuid.UUID | None = None
    contact_id: uuid.UUID | None = None
    erp_customer_id: uuid.UUID | None = None
    product_id: uuid.UUID | None = None
    warehouse_id: uuid.UUID | None = None
    product_quantity: Decimal | None = Field(
        default=None, gt=Decimal("0"), max_digits=14, decimal_places=3
    )
    auto_reserve_on_win: bool | None = None
    owner_user_id: uuid.UUID | None = None
    value_amount: Decimal | None = Field(
        default=None, ge=Decimal("0.00"), max_digits=14, decimal_places=2
    )
    probability: int | None = Field(default=None, ge=0, le=100)
    expected_close_date: date | None = None
    lost_reason: str | None = Field(default=None, max_length=255)
    notes: str | None = Field(default=None, max_length=4000)


class CRMDealRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    title: str
    pipeline_id: uuid.UUID
    stage_id: uuid.UUID
    stage_code: str
    stage_name: str
    company_id: uuid.UUID | None
    company_name: str | None
    contact_id: uuid.UUID | None
    contact_name: str | None
    erp_customer_id: uuid.UUID | None = None
    product_id: uuid.UUID | None = None
    product_sku: str | None = None
    product_name: str | None = None
    warehouse_id: uuid.UUID | None = None
    warehouse_name: str | None = None
    product_quantity: Decimal | None = None
    auto_reserve_on_win: bool = False
    owner_user_id: uuid.UUID | None
    owner_name: str | None
    value_amount: Decimal
    currency: str
    probability: int = 20
    expected_close_date: date | None
    status: str
    lost_reason: str = ""
    closed_at: datetime | None
    notes: str
    created_at: datetime
    updated_at: datetime


class CRMLeadConversionResponse(BaseModel):
    lead: CRMLeadRead
    contact: CRMContactRead
    company: CRMCompanyRead | None
    erp_customer_id: uuid.UUID
    deal: CRMDealRead | None = None
    already_converted: bool


class CRMInteractionCreate(BaseModel):
    interaction_type: InteractionType = "note"
    subject: str = Field(min_length=2, max_length=200)
    body: str = Field(default="", max_length=4000)


class CRMInteractionRead(BaseModel):
    id: uuid.UUID
    entity_type: str
    entity_id: uuid.UUID
    interaction_type: str
    subject: str
    body: str
    actor_user_id: uuid.UUID | None
    actor_name: str
    occurred_at: datetime


class CRMFollowUpTaskCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=4000)
    priority: TaskPriority = "medium"
    due_at: datetime | None = None
    assignee_user_id: uuid.UUID | None = None


class CRMLeadDetailRead(CRMLeadRead):
    interactions: list[CRMInteractionRead]
    tasks: list[TaskRead]


class CRMDealCreateProjectRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=180)
    description: str | None = Field(default=None, max_length=4000)
    priority: Literal["low", "medium", "high", "urgent"] = "medium"
    status: Literal["planned", "active"] = "active"
    owner_user_id: uuid.UUID | None = None
    start_date: date | None = None
    target_end_date: date | None = None


class CRMDealLinkedProjectRead(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    status: str
    progress_percent: int


class CRMDealLinkedReservationRead(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID
    product_sku: str
    product_name: str
    warehouse_id: uuid.UUID
    warehouse_name: str
    quantity: Decimal
    status: str
    created_at: datetime


class CRMDealDetailRead(CRMDealRead):
    interactions: list[CRMInteractionRead]
    tasks: list[TaskRead]
    linked_project: CRMDealLinkedProjectRead | None = None
    linked_reservation: CRMDealLinkedReservationRead | None = None


class CRMContactDetailRead(CRMContactRead):
    deals: list[CRMDealRead]
    interactions: list[CRMInteractionRead]
    tasks: list[TaskRead]


class CRMCompanyDetailRead(CRMCompanyRead):
    contacts: list[CRMContactRead]
    deals: list[CRMDealRead]
    interactions: list[CRMInteractionRead]
    tasks: list[TaskRead]


class CRMStageAnalytics(BaseModel):
    stage_id: uuid.UUID
    stage_name: str
    deal_count: int
    total_value: Decimal


class CRMAnalyticsSummary(BaseModel):
    total_leads: int
    new_leads: int = 0
    qualified_leads: int
    converted_leads: int
    conversion_rate_percent: Decimal = Decimal("0.00")
    open_deals_count: int
    open_pipeline_value: Decimal
    won_deals_count: int
    lost_deals_count: int = 0
    won_deals_value: Decimal
    upcoming_followups_count: int = 0
    overdue_followups_count: int = 0
    stages: list[CRMStageAnalytics]


class CRMActivityFeedRead(BaseModel):
    recent_interactions: list[CRMInteractionRead]
    upcoming_followups: list[TaskRead]
    overdue_followups: list[TaskRead]
