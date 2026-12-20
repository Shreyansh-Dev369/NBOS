"""Marketing Operations and Customer Support / Helpdesk ORM models."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from nbos.db.base import Base, JSONBCompat, TimestampMixin, UUIDPrimaryKeyMixin, utc_now

# ---- Marketing ----


class MarketingCampaign(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "marketing_campaigns"
    __table_args__ = (
        UniqueConstraint("organization_id", "code", name="uq_mkt_camp_org_code"),
        Index("ix_mkt_camp_org_status", "organization_id", "status"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    objective: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    channel: Mapped[str] = mapped_column(
        String(48), default="multi_channel", nullable=False
    )  # email | social | search | events | content | multi_channel
    status: Mapped[str] = mapped_column(
        String(24), default="draft", nullable=False
    )  # draft | active | paused | completed
    start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    budget_amount: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    owner_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)


class MarketingSegment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "marketing_segments"
    __table_args__ = (UniqueConstraint("organization_id", "name", name="uq_mkt_seg_org_name"),)

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    description: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    target_entity: Mapped[str] = mapped_column(
        String(32), default="leads", nullable=False
    )  # leads | contacts | companies
    criteria_json: Mapped[dict[str, Any]] = mapped_column(JSONBCompat, default=dict, nullable=False)


class MarketingCampaignActivity(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "marketing_campaign_activities"

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    campaign_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("marketing_campaigns.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    activity_type: Mapped[str] = mapped_column(String(48), nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    scheduled_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(
        String(24), default="planned", nullable=False
    )  # planned | executed | cancelled
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)

    campaign: Mapped[MarketingCampaign] = relationship()


class MarketingCampaignExpense(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "marketing_campaign_expenses"
    __table_args__ = (CheckConstraint("amount > 0", name="ck_mkt_exp_pos"),)

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    campaign_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("marketing_campaigns.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    expense_date: Mapped[date] = mapped_column(Date, nullable=False)
    vendor_name: Mapped[str] = mapped_column(String(140), default="", nullable=False)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    finance_transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("finance_transactions.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

    campaign: Mapped[MarketingCampaign] = relationship()


class MarketingLeadAttribution(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "marketing_lead_attributions"
    __table_args__ = (
        UniqueConstraint("organization_id", "campaign_id", "lead_id", name="uq_mkt_attr_camp_lead"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    campaign_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("marketing_campaigns.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    lead_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("crm_leads.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    deal_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("crm_deals.id", ondelete="SET NULL"), nullable=True
    )
    touch_type: Mapped[str] = mapped_column(
        String(24), default="first_touch", nullable=False
    )  # first_touch | last_touch | multi_touch
    attributed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

    campaign: Mapped[MarketingCampaign] = relationship()
    lead: Mapped[Any] = relationship("CRMLead")
    deal: Mapped[Any] = relationship("CRMDeal")


# ---- Helpdesk & Support ----


class HelpdeskSLAPolicy(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "helpdesk_sla_policies"
    __table_args__ = (UniqueConstraint("organization_id", "name", name="uq_hd_sla_org_name"),)

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    priority: Mapped[str] = mapped_column(String(24), default="medium", nullable=False)
    first_response_minutes: Mapped[int] = mapped_column(Integer, default=240, nullable=False)
    resolution_minutes: Mapped[int] = mapped_column(Integer, default=1440, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class HelpdeskEscalationRule(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "helpdesk_escalation_rules"

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    priority: Mapped[str] = mapped_column(String(24), default="high", nullable=False)
    escalate_after_minutes: Mapped[int] = mapped_column(Integer, default=120, nullable=False)
    target_role_slug: Mapped[str] = mapped_column(String(64), default="manager", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class HelpdeskTicket(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Lifecycle: open -> assigned -> in_progress -> waiting -> resolved -> closed (+ reopen)."""

    __tablename__ = "helpdesk_tickets"
    __table_args__ = (
        UniqueConstraint("organization_id", "ticket_number", name="uq_hd_tkt_org_num"),
        Index("ix_hd_tkt_org_status", "organization_id", "status"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    ticket_number: Mapped[str] = mapped_column(String(48), nullable=False)
    subject: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    category: Mapped[str] = mapped_column(String(64), default="general", nullable=False)
    priority: Mapped[str] = mapped_column(
        String(24), default="medium", nullable=False
    )  # low | medium | high | urgent
    status: Mapped[str] = mapped_column(
        String(24), default="open", nullable=False
    )  # open | assigned | in_progress | waiting | resolved | closed
    customer_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("erp_customers.id", ondelete="SET NULL"), nullable=True
    )
    contact_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("crm_contacts.id", ondelete="SET NULL"), nullable=True
    )
    company_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("crm_companies.id", ondelete="SET NULL"), nullable=True
    )
    assignee_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    sla_policy_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("helpdesk_sla_policies.id", ondelete="SET NULL"),
        nullable=True,
    )
    first_response_due_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    resolution_due_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    first_responded_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_escalated: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    escalated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    customer: Mapped[Any] = relationship("ERPCustomer")
    contact: Mapped[Any] = relationship("CRMContact")
    company: Mapped[Any] = relationship("CRMCompany")
    assignee: Mapped[Any] = relationship("User", foreign_keys=[assignee_user_id])
    sla_policy: Mapped[HelpdeskSLAPolicy | None] = relationship()


class HelpdeskTicketComment(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "helpdesk_ticket_comments"
    __table_args__ = (Index("ix_hd_cmt_org_tkt", "organization_id", "ticket_id"),)

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    ticket_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("helpdesk_tickets.id", ondelete="CASCADE"), nullable=False
    )
    author_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    body: Mapped[str] = mapped_column(Text, nullable=False)
    is_internal: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

    author: Mapped[Any] = relationship("User", foreign_keys=[author_user_id])


class HelpdeskTicketAttachment(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "helpdesk_ticket_attachments"

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    ticket_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("helpdesk_tickets.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    is_internal: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(120), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    sha256_hex: Mapped[str] = mapped_column(String(64), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(255), nullable=False)
    uploaded_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class HelpdeskTicketHistory(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "helpdesk_ticket_history"

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    ticket_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("helpdesk_tickets.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    event_type: Mapped[str] = mapped_column(String(48), nullable=False)
    from_value: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    to_value: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    summary: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
