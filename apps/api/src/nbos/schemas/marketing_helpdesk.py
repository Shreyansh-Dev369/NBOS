"""Pydantic schemas for NBOS V2 Marketing & Helpdesk modules."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field

# ---- Marketing ----


class MarketingCampaignCreate(BaseModel):
    code: str | None = Field(default=None, max_length=32)
    name: str = Field(min_length=2, max_length=160)
    objective: str = Field(default="", max_length=160)
    channel: Literal["email", "social", "search", "events", "content", "multi_channel"] = (
        "multi_channel"
    )
    status: Literal["draft", "active", "paused", "completed"] = "draft"
    start_date: date | None = None
    end_date: date | None = None
    budget_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    notes: str = Field(default="", max_length=2000)


class MarketingCampaignUpdate(BaseModel):
    status: Literal["draft", "active", "paused", "completed"] | None = None
    budget_amount: Decimal | None = Field(default=None, ge=0)
    objective: str | None = Field(default=None, max_length=160)
    notes: str | None = Field(default=None, max_length=2000)


class MarketingCampaignRead(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    objective: str
    channel: str
    status: str
    start_date: date | None
    end_date: date | None
    budget_amount: Decimal
    currency: str
    notes: str
    spent_amount: Decimal = Decimal("0.00")
    remaining_budget: Decimal = Decimal("0.00")
    attributed_leads: int = 0
    converted_leads: int = 0
    attributed_deals: int = 0
    won_deal_value: Decimal = Decimal("0.00")
    created_at: datetime


class MarketingSegmentCreate(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    description: str = Field(default="", max_length=255)
    target_entity: Literal["leads", "contacts", "companies"] = "leads"
    criteria_json: dict[str, Any] = Field(default_factory=dict)


class MarketingSegmentRead(BaseModel):
    id: uuid.UUID
    name: str
    description: str
    target_entity: str
    criteria_json: dict[str, Any]
    created_at: datetime


class MarketingActivityCreate(BaseModel):
    campaign_id: uuid.UUID
    activity_type: str = Field(min_length=2, max_length=48)
    title: str = Field(min_length=2, max_length=160)
    scheduled_date: date | None = None
    status: Literal["planned", "executed", "cancelled"] = "planned"
    notes: str = Field(default="", max_length=2000)


class MarketingActivityRead(BaseModel):
    id: uuid.UUID
    campaign_id: uuid.UUID
    campaign_name: str
    activity_type: str
    title: str
    scheduled_date: date | None
    status: str
    notes: str


class MarketingExpenseCreate(BaseModel):
    campaign_id: uuid.UUID
    amount: Decimal = Field(gt=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    expense_date: date
    vendor_name: str = Field(default="", max_length=140)
    description: str = Field(min_length=2, max_length=255)


class MarketingExpenseRead(BaseModel):
    id: uuid.UUID
    campaign_id: uuid.UUID
    campaign_name: str
    amount: Decimal
    currency: str
    expense_date: date
    vendor_name: str
    description: str


class MarketingAttributionCreate(BaseModel):
    campaign_id: uuid.UUID
    lead_id: uuid.UUID
    deal_id: uuid.UUID | None = None
    touch_type: Literal["first_touch", "last_touch", "multi_touch"] = "first_touch"


class MarketingAttributionRead(BaseModel):
    id: uuid.UUID
    campaign_id: uuid.UUID
    campaign_name: str
    lead_id: uuid.UUID
    lead_name: str
    lead_status: str
    deal_id: uuid.UUID | None
    deal_title: str | None
    touch_type: str
    attributed_at: datetime


class MarketingSummaryRead(BaseModel):
    total_campaigns: int
    active_campaigns: int
    total_budget: Decimal
    total_expenses: Decimal
    attributed_leads: int
    converted_leads: int
    won_deal_value: Decimal
    currency: str
    integration_disclaimer: str


# ---- Helpdesk ----


class HelpdeskSLACreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    priority: Literal["low", "medium", "high", "urgent"] = "medium"
    first_response_minutes: int = Field(ge=5, le=10080)
    resolution_minutes: int = Field(ge=15, le=43200)


class HelpdeskSLARead(BaseModel):
    id: uuid.UUID
    name: str
    priority: str
    first_response_minutes: int
    resolution_minutes: int
    is_active: bool


class HelpdeskEscalationCreate(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    priority: Literal["low", "medium", "high", "urgent"] = "high"
    escalate_after_minutes: int = Field(ge=5, le=43200)
    target_role_slug: str = Field(default="manager", min_length=2, max_length=64)


class HelpdeskEscalationRead(BaseModel):
    id: uuid.UUID
    name: str
    priority: str
    escalate_after_minutes: int
    target_role_slug: str
    is_active: bool


TicketStatus = Literal["open", "assigned", "in_progress", "waiting", "resolved", "closed"]


class HelpdeskTicketCreate(BaseModel):
    subject: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=4000)
    category: str = Field(default="general", max_length=64)
    priority: Literal["low", "medium", "high", "urgent"] = "medium"
    customer_id: uuid.UUID | None = None
    contact_id: uuid.UUID | None = None
    company_id: uuid.UUID | None = None
    assignee_user_id: uuid.UUID | None = None


class HelpdeskTicketUpdate(BaseModel):
    status: TicketStatus | None = None
    priority: Literal["low", "medium", "high", "urgent"] | None = None
    category: str | None = Field(default=None, max_length=64)
    assignee_user_id: uuid.UUID | None = None
    escalate: bool | None = None


class HelpdeskCommentCreate(BaseModel):
    body: str = Field(min_length=1, max_length=4000)
    is_internal: bool = False


class HelpdeskCommentRead(BaseModel):
    id: uuid.UUID
    ticket_id: uuid.UUID
    author_user_id: uuid.UUID | None
    author_name: str
    body: str
    is_internal: bool
    created_at: datetime


class HelpdeskAttachmentRead(BaseModel):
    id: uuid.UUID
    ticket_id: uuid.UUID
    is_internal: bool
    filename: str
    mime_type: str
    file_size_bytes: int
    sha256_hex: str
    created_at: datetime


class HelpdeskHistoryRead(BaseModel):
    id: uuid.UUID
    event_type: str
    from_value: str
    to_value: str
    summary: str
    created_at: datetime


class HelpdeskTicketRead(BaseModel):
    id: uuid.UUID
    ticket_number: str
    subject: str
    description: str
    category: str
    priority: str
    status: str
    customer_id: uuid.UUID | None
    customer_name: str | None
    contact_id: uuid.UUID | None
    company_id: uuid.UUID | None
    company_name: str | None
    assignee_user_id: uuid.UUID | None
    assignee_name: str | None
    first_response_due_at: datetime | None
    resolution_due_at: datetime | None
    first_responded_at: datetime | None
    resolved_at: datetime | None
    closed_at: datetime | None
    is_escalated: bool
    created_at: datetime
    updated_at: datetime


class HelpdeskTicketDetailRead(HelpdeskTicketRead):
    comments: list[HelpdeskCommentRead]
    attachments: list[HelpdeskAttachmentRead]
    history: list[HelpdeskHistoryRead]


class HelpdeskSummaryRead(BaseModel):
    total_tickets: int
    open_tickets: int
    in_progress_tickets: int
    waiting_tickets: int
    resolved_tickets: int
    closed_tickets: int
    escalated_tickets: int
    avg_resolution_hours: Decimal | None
    integration_disclaimer: str
