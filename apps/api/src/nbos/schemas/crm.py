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
InteractionType = Literal["call", "email", "meeting", "note"]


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
    phone: str = Field(default="", max_length=48)
    owner_user_id: uuid.UUID | None = None
    notes: str = Field(default="", max_length=4000)


class CRMCompanyRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    industry: str
    website: str
    phone: str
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
    source: LeadSource = "inbound"
    status: Literal["new", "contacted", "qualified"] = "new"
    owner_user_id: uuid.UUID | None = None
    notes: str = Field(default="", max_length=4000)


class CRMLeadUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=180)
    email: str | None = Field(default=None, max_length=320)
    phone: str | None = Field(default=None, max_length=48)
    company_name: str | None = Field(default=None, max_length=180)
    source: LeadSource | None = None
    status: LeadStatus | None = None
    owner_user_id: uuid.UUID | None = None
    notes: str | None = Field(default=None, max_length=4000)


class CRMLeadRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    full_name: str
    email: str
    phone: str
    company_name: str
    source: str
    status: str
    owner_user_id: uuid.UUID | None
    owner_name: str | None
    notes: str
    converted_at: datetime | None
    converted_contact_id: uuid.UUID | None
    converted_company_id: uuid.UUID | None
    converted_erp_customer_id: uuid.UUID | None
    created_at: datetime
    updated_at: datetime


class CRMLeadConversionResponse(BaseModel):
    lead: CRMLeadRead
    contact: CRMContactRead
    company: CRMCompanyRead | None
    erp_customer_id: uuid.UUID
    already_converted: bool


class CRMDealCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    pipeline_id: uuid.UUID | None = None
    stage_id: uuid.UUID | None = None
    company_id: uuid.UUID | None = None
    contact_id: uuid.UUID | None = None
    owner_user_id: uuid.UUID | None = None
    value_amount: Decimal = Field(
        default=Decimal("0.00"), ge=Decimal("0.00"), max_digits=14, decimal_places=2
    )
    currency: str = Field(default="USD", pattern=r"^[A-Z]{3}$")
    expected_close_date: date | None = None
    notes: str = Field(default="", max_length=4000)


class CRMDealUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    stage_id: uuid.UUID | None = None
    company_id: uuid.UUID | None = None
    contact_id: uuid.UUID | None = None
    owner_user_id: uuid.UUID | None = None
    value_amount: Decimal | None = Field(
        default=None, ge=Decimal("0.00"), max_digits=14, decimal_places=2
    )
    expected_close_date: date | None = None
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
    owner_user_id: uuid.UUID | None
    owner_name: str | None
    value_amount: Decimal
    currency: str
    expected_close_date: date | None
    status: str
    closed_at: datetime | None
    notes: str
    created_at: datetime
    updated_at: datetime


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


class CRMDealDetailRead(CRMDealRead):
    interactions: list[CRMInteractionRead]
    tasks: list[TaskRead]


class CRMStageAnalytics(BaseModel):
    stage_id: uuid.UUID
    stage_name: str
    deal_count: int
    total_value: Decimal


class CRMAnalyticsSummary(BaseModel):
    total_leads: int
    qualified_leads: int
    converted_leads: int
    open_deals_count: int
    open_pipeline_value: Decimal
    won_deals_count: int
    won_deals_value: Decimal
    stages: list[CRMStageAnalytics]
