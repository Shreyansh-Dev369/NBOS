"""Marketing & Helpdesk services with CRM integration and strict internal-note isolation."""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.config import Settings
from nbos.core.errors import AuthorizationError, ConflictError, NotFoundError, ValidationError
from nbos.db.models import (
    CRMCompany,
    CRMContact,
    CRMDeal,
    CRMInteraction,
    CRMLead,
    ERPCustomer,
    HelpdeskEscalationRule,
    HelpdeskSLAPolicy,
    HelpdeskTicket,
    HelpdeskTicketAttachment,
    HelpdeskTicketComment,
    HelpdeskTicketHistory,
    MarketingCampaign,
    MarketingCampaignActivity,
    MarketingCampaignExpense,
    MarketingLeadAttribution,
    MarketingSegment,
)
from nbos.db.repository import TenantContext
from nbos.schemas.marketing_helpdesk import (
    HelpdeskAttachmentRead,
    HelpdeskCommentCreate,
    HelpdeskCommentRead,
    HelpdeskEscalationCreate,
    HelpdeskHistoryRead,
    HelpdeskSLACreate,
    HelpdeskSummaryRead,
    HelpdeskTicketCreate,
    HelpdeskTicketDetailRead,
    HelpdeskTicketRead,
    HelpdeskTicketUpdate,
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
    MarketingSummaryRead,
)
from nbos.services._helpers import ensure_active_org_member, money
from nbos.services.audit_service import record_audit_event
from nbos.services.file_storage import read_tenant_file, save_tenant_file
from nbos.services.workflow_service import dispatch_workflow_event

ZERO = Decimal("0.00")
MKT_DISCLAIMER = (
    "Internal campaign planning, expense tracking, and CRM lead attribution only. "
    "No live email, SMS, WhatsApp, or ad-platform delivery integration is connected."
)
HD_DISCLAIMER = (
    "Internal web helpdesk with SLA target calculation and CRM logging. "
    "No external email or WhatsApp ticket sync is connected."
)


def _gen_ref(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(3).upper()}"


# ================= MARKETING =================


async def _campaign_metrics(
    session: AsyncSession, org_id: uuid.UUID
) -> tuple[dict[uuid.UUID, Decimal], dict[uuid.UUID, tuple[int, int, int, Decimal]]]:
    exp_rows = (
        await session.execute(
            select(
                MarketingCampaignExpense.campaign_id,
                func.coalesce(func.sum(MarketingCampaignExpense.amount), 0),
            )
            .where(MarketingCampaignExpense.organization_id == org_id)
            .group_by(MarketingCampaignExpense.campaign_id)
        )
    ).all()
    spent_map = {cid: money(Decimal(str(s))) for cid, s in exp_rows}

    attrs = (
        (
            await session.execute(
                select(MarketingLeadAttribution)
                .where(MarketingLeadAttribution.organization_id == org_id)
                .options(
                    selectinload(MarketingLeadAttribution.lead),
                    selectinload(MarketingLeadAttribution.deal),
                )
            )
        )
        .scalars()
        .all()
    )
    attr_map: dict[uuid.UUID, tuple[int, int, int, Decimal]] = {}
    for a in attrs:
        leads, conv, deals, won_val = attr_map.get(a.campaign_id, (0, 0, 0, ZERO))
        leads += 1
        if a.lead and a.lead.status == "converted":
            conv += 1
        if a.deal is not None:
            deals += 1
            if a.deal.status == "won":
                won_val = money(won_val + a.deal.value_amount)
        attr_map[a.campaign_id] = (leads, conv, deals, won_val)
    return spent_map, attr_map


async def get_marketing_summary(
    session: AsyncSession, *, tenant: TenantContext
) -> MarketingSummaryRead:
    org_id = tenant.organization_id
    camps = (
        (
            await session.execute(
                select(MarketingCampaign).where(MarketingCampaign.organization_id == org_id)
            )
        )
        .scalars()
        .all()
    )
    spent_map, attr_map = await _campaign_metrics(session, org_id)
    total_budget = money(sum((c.budget_amount for c in camps), ZERO))
    total_exp = money(sum(spent_map.values(), ZERO))
    leads = sum(v[0] for v in attr_map.values())
    conv = sum(v[1] for v in attr_map.values())
    won_val = money(sum((v[3] for v in attr_map.values()), ZERO))
    return MarketingSummaryRead(
        total_campaigns=len(camps),
        active_campaigns=sum(1 for c in camps if c.status == "active"),
        total_budget=total_budget,
        total_expenses=total_exp,
        attributed_leads=leads,
        converted_leads=conv,
        won_deal_value=won_val,
        currency=camps[0].currency if camps else "USD",
        integration_disclaimer=MKT_DISCLAIMER,
    )


async def list_campaigns(
    session: AsyncSession, *, tenant: TenantContext
) -> list[MarketingCampaignRead]:
    org_id = tenant.organization_id
    camps = (
        (
            await session.execute(
                select(MarketingCampaign)
                .where(MarketingCampaign.organization_id == org_id)
                .order_by(MarketingCampaign.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    spent_map, attr_map = await _campaign_metrics(session, org_id)
    out: list[MarketingCampaignRead] = []
    for c in camps:
        spent = spent_map.get(c.id, ZERO)
        leads, conv, deals, won_val = attr_map.get(c.id, (0, 0, 0, ZERO))
        out.append(
            MarketingCampaignRead(
                id=c.id,
                code=c.code,
                name=c.name,
                objective=c.objective,
                channel=c.channel,
                status=c.status,
                start_date=c.start_date,
                end_date=c.end_date,
                budget_amount=c.budget_amount,
                currency=c.currency,
                notes=c.notes,
                spent_amount=spent,
                remaining_budget=money(c.budget_amount - spent),
                attributed_leads=leads,
                converted_leads=conv,
                attributed_deals=deals,
                won_deal_value=won_val,
                created_at=c.created_at,
            )
        )
    return out


async def create_campaign(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: MarketingCampaignCreate,
    ip_address: str,
) -> MarketingCampaignRead:
    org_id = tenant.organization_id
    code = (payload.code or _gen_ref("CMP")).strip().upper()
    dup = (
        await session.execute(
            select(MarketingCampaign.id).where(
                MarketingCampaign.organization_id == org_id, MarketingCampaign.code == code
            )
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError(f"Campaign code '{code}' already exists.")
    c = MarketingCampaign(
        organization_id=org_id,
        code=code,
        name=payload.name.strip(),
        objective=payload.objective.strip(),
        channel=payload.channel,
        status=payload.status,
        start_date=payload.start_date,
        end_date=payload.end_date,
        budget_amount=money(payload.budget_amount),
        currency=payload.currency.upper(),
        owner_user_id=tenant.user_id,
        notes=payload.notes.strip(),
    )
    session.add(c)
    await session.flush()
    await record_audit_event(
        session,
        action="marketing.campaign.create",
        entity_type="marketing_campaign",
        entity_id=str(c.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": c.code, "status": c.status},
    )
    await session.commit()
    return MarketingCampaignRead(
        id=c.id,
        code=c.code,
        name=c.name,
        objective=c.objective,
        channel=c.channel,
        status=c.status,
        start_date=c.start_date,
        end_date=c.end_date,
        budget_amount=c.budget_amount,
        currency=c.currency,
        notes=c.notes,
        remaining_budget=c.budget_amount,
        created_at=c.created_at,
    )


async def update_campaign(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    campaign_id: uuid.UUID,
    payload: MarketingCampaignUpdate,
    ip_address: str,
) -> MarketingCampaignRead:
    c = (
        await session.execute(
            select(MarketingCampaign).where(
                MarketingCampaign.id == campaign_id,
                MarketingCampaign.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if c is None:
        raise NotFoundError("Campaign was not found.")
    if payload.status is not None:
        c.status = payload.status
    if payload.budget_amount is not None:
        c.budget_amount = money(payload.budget_amount)
    if payload.objective is not None:
        c.objective = payload.objective.strip()
    if payload.notes is not None:
        c.notes = payload.notes.strip()
    await record_audit_event(
        session,
        action="marketing.campaign.update",
        entity_type="marketing_campaign",
        entity_id=str(c.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": c.code, "status": c.status},
    )
    await session.commit()
    camps = await list_campaigns(session, tenant=tenant)
    return next(x for x in camps if x.id == c.id)


async def list_segments(session: AsyncSession, *, tenant: TenantContext) -> list[MarketingSegment]:
    rows = (
        (
            await session.execute(
                select(MarketingSegment)
                .where(MarketingSegment.organization_id == tenant.organization_id)
                .order_by(MarketingSegment.name.asc())
            )
        )
        .scalars()
        .all()
    )
    return list(rows)


async def create_segment(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: MarketingSegmentCreate,
    ip_address: str,
) -> MarketingSegment:
    seg = MarketingSegment(
        organization_id=tenant.organization_id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        target_entity=payload.target_entity,
        criteria_json=dict(payload.criteria_json),
    )
    session.add(seg)
    await session.flush()
    await record_audit_event(
        session,
        action="marketing.segment.create",
        entity_type="marketing_segment",
        entity_id=str(seg.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"name": seg.name},
    )
    await session.commit()
    await session.refresh(seg)
    return seg


async def create_campaign_activity(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: MarketingActivityCreate,
    ip_address: str,
) -> MarketingActivityRead:
    camp = (
        await session.execute(
            select(MarketingCampaign).where(
                MarketingCampaign.id == payload.campaign_id,
                MarketingCampaign.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if camp is None:
        raise ValidationError("Campaign does not belong to this organization.")
    act = MarketingCampaignActivity(
        organization_id=tenant.organization_id,
        campaign_id=camp.id,
        activity_type=payload.activity_type.strip(),
        title=payload.title.strip(),
        scheduled_date=payload.scheduled_date,
        status=payload.status,
        notes=payload.notes.strip(),
    )
    session.add(act)
    await session.flush()
    await record_audit_event(
        session,
        action="marketing.activity.create",
        entity_type="marketing_activity",
        entity_id=str(act.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"campaign_code": camp.code},
    )
    await session.commit()
    return MarketingActivityRead(
        id=act.id,
        campaign_id=camp.id,
        campaign_name=camp.name,
        activity_type=act.activity_type,
        title=act.title,
        scheduled_date=act.scheduled_date,
        status=act.status,
        notes=act.notes,
    )


async def list_campaign_activities(
    session: AsyncSession, *, tenant: TenantContext
) -> list[MarketingActivityRead]:
    rows = (
        (
            await session.execute(
                select(MarketingCampaignActivity)
                .where(MarketingCampaignActivity.organization_id == tenant.organization_id)
                .options(selectinload(MarketingCampaignActivity.campaign))
                .order_by(MarketingCampaignActivity.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [
        MarketingActivityRead(
            id=a.id,
            campaign_id=a.campaign_id,
            campaign_name=a.campaign.name,
            activity_type=a.activity_type,
            title=a.title,
            scheduled_date=a.scheduled_date,
            status=a.status,
            notes=a.notes,
        )
        for a in rows
    ]


async def create_campaign_expense(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: MarketingExpenseCreate,
    ip_address: str,
) -> MarketingExpenseRead:
    camp = (
        await session.execute(
            select(MarketingCampaign).where(
                MarketingCampaign.id == payload.campaign_id,
                MarketingCampaign.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if camp is None:
        raise ValidationError("Campaign does not belong to this organization.")
    exp = MarketingCampaignExpense(
        organization_id=tenant.organization_id,
        campaign_id=camp.id,
        amount=money(payload.amount),
        currency=payload.currency.upper(),
        expense_date=payload.expense_date,
        vendor_name=payload.vendor_name.strip(),
        description=payload.description.strip(),
    )
    session.add(exp)
    await session.flush()
    await record_audit_event(
        session,
        action="marketing.expense.create",
        entity_type="marketing_expense",
        entity_id=str(exp.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"campaign_code": camp.code, "amount": str(exp.amount)},
    )
    await session.commit()
    return MarketingExpenseRead(
        id=exp.id,
        campaign_id=camp.id,
        campaign_name=camp.name,
        amount=exp.amount,
        currency=exp.currency,
        expense_date=exp.expense_date,
        vendor_name=exp.vendor_name,
        description=exp.description,
    )


async def list_campaign_expenses(
    session: AsyncSession, *, tenant: TenantContext
) -> list[MarketingExpenseRead]:
    rows = (
        (
            await session.execute(
                select(MarketingCampaignExpense)
                .where(MarketingCampaignExpense.organization_id == tenant.organization_id)
                .options(selectinload(MarketingCampaignExpense.campaign))
                .order_by(MarketingCampaignExpense.expense_date.desc())
            )
        )
        .scalars()
        .all()
    )
    return [
        MarketingExpenseRead(
            id=e.id,
            campaign_id=e.campaign_id,
            campaign_name=e.campaign.name,
            amount=e.amount,
            currency=e.currency,
            expense_date=e.expense_date,
            vendor_name=e.vendor_name,
            description=e.description,
        )
        for e in rows
    ]


async def attribute_lead_to_campaign(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: MarketingAttributionCreate,
    ip_address: str,
) -> MarketingAttributionRead:
    org_id = tenant.organization_id
    camp = (
        await session.execute(
            select(MarketingCampaign).where(
                MarketingCampaign.id == payload.campaign_id,
                MarketingCampaign.organization_id == org_id,
            )
        )
    ).scalar_one_or_none()
    lead = (
        await session.execute(
            select(CRMLead).where(CRMLead.id == payload.lead_id, CRMLead.organization_id == org_id)
        )
    ).scalar_one_or_none()
    if camp is None or lead is None:
        raise ValidationError("Campaign and CRM lead must belong to this organization.")
    deal: CRMDeal | None = None
    if payload.deal_id is not None:
        deal = (
            await session.execute(
                select(CRMDeal).where(
                    CRMDeal.id == payload.deal_id, CRMDeal.organization_id == org_id
                )
            )
        ).scalar_one_or_none()
        if deal is None:
            raise ValidationError("CRM deal does not belong to this organization.")
    dup = (
        await session.execute(
            select(MarketingLeadAttribution.id).where(
                MarketingLeadAttribution.organization_id == org_id,
                MarketingLeadAttribution.campaign_id == camp.id,
                MarketingLeadAttribution.lead_id == lead.id,
            )
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError("Lead is already attributed to this campaign.")
    attr = MarketingLeadAttribution(
        organization_id=org_id,
        campaign_id=camp.id,
        lead_id=lead.id,
        deal_id=deal.id if deal else None,
        touch_type=payload.touch_type,
    )
    if lead.source_campaign_id is None:
        lead.source_campaign_id = camp.id
    session.add(attr)
    await session.flush()
    await record_audit_event(
        session,
        action="marketing.attribution.create",
        entity_type="marketing_attribution",
        entity_id=str(attr.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"campaign_code": camp.code, "lead_id": str(lead.id)},
    )
    await dispatch_workflow_event(
        session,
        organization_id=org_id,
        event_type="marketing.lead.attributed",
        event_id=str(attr.id),
        payload={"campaign_id": str(camp.id), "lead_id": str(lead.id)},
        tenant=tenant,
    )
    await session.commit()
    return MarketingAttributionRead(
        id=attr.id,
        campaign_id=camp.id,
        campaign_name=camp.name,
        lead_id=lead.id,
        lead_name=lead.full_name,
        lead_status=lead.status,
        deal_id=deal.id if deal else None,
        deal_title=deal.title if deal else None,
        touch_type=attr.touch_type,
        attributed_at=attr.attributed_at,
    )


async def list_attributions(
    session: AsyncSession, *, tenant: TenantContext
) -> list[MarketingAttributionRead]:
    rows = (
        (
            await session.execute(
                select(MarketingLeadAttribution)
                .where(MarketingLeadAttribution.organization_id == tenant.organization_id)
                .options(
                    selectinload(MarketingLeadAttribution.campaign),
                    selectinload(MarketingLeadAttribution.lead),
                    selectinload(MarketingLeadAttribution.deal),
                )
                .order_by(MarketingLeadAttribution.attributed_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [
        MarketingAttributionRead(
            id=a.id,
            campaign_id=a.campaign_id,
            campaign_name=a.campaign.name,
            lead_id=a.lead_id,
            lead_name=a.lead.full_name,
            lead_status=a.lead.status,
            deal_id=a.deal_id,
            deal_title=a.deal.title if a.deal else None,
            touch_type=a.touch_type,
            attributed_at=a.attributed_at,
        )
        for a in rows
    ]


# ================= HELPDESK =================

_VALID_TICKET_TRANSITIONS: dict[str, set[str]] = {
    "open": {"assigned", "in_progress", "waiting", "resolved", "closed"},
    "assigned": {"open", "in_progress", "waiting", "resolved", "closed"},
    "in_progress": {"waiting", "resolved", "closed", "assigned"},
    "waiting": {"in_progress", "resolved", "closed"},
    "resolved": {"closed", "open", "in_progress"},  # Reopen supported
    "closed": {"open"},  # Reopen supported
}


def _ticket_to_read(t: HelpdeskTicket) -> HelpdeskTicketRead:
    return HelpdeskTicketRead(
        id=t.id,
        ticket_number=t.ticket_number,
        subject=t.subject,
        description=t.description,
        category=t.category,
        priority=t.priority,
        status=t.status,
        customer_id=t.customer_id,
        customer_name=t.customer.name if t.customer else None,
        contact_id=t.contact_id,
        company_id=t.company_id,
        company_name=t.company.name if t.company else None,
        assignee_user_id=t.assignee_user_id,
        assignee_name=t.assignee.full_name if t.assignee else None,
        first_response_due_at=t.first_response_due_at,
        resolution_due_at=t.resolution_due_at,
        first_responded_at=t.first_responded_at,
        resolved_at=t.resolved_at,
        closed_at=t.closed_at,
        is_escalated=t.is_escalated,
        created_at=t.created_at,
        updated_at=t.updated_at,
    )


async def get_helpdesk_summary(
    session: AsyncSession, *, tenant: TenantContext
) -> HelpdeskSummaryRead:
    rows = (
        (
            await session.execute(
                select(HelpdeskTicket).where(
                    HelpdeskTicket.organization_id == tenant.organization_id
                )
            )
        )
        .scalars()
        .all()
    )
    by_status: dict[str, int] = {}
    res_durations: list[Decimal] = []
    for t in rows:
        by_status[t.status] = by_status.get(t.status, 0) + 1
        if t.resolved_at is not None:
            ca = t.created_at.replace(tzinfo=UTC) if t.created_at.tzinfo is None else t.created_at
            ra = (
                t.resolved_at.replace(tzinfo=UTC) if t.resolved_at.tzinfo is None else t.resolved_at
            )
            hrs = Decimal(max(0, int((ra - ca).total_seconds()))) / Decimal("3600")
            res_durations.append(hrs)
    avg_hrs = (
        (sum(res_durations, Decimal("0")) / Decimal(len(res_durations))).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        if res_durations
        else None
    )
    return HelpdeskSummaryRead(
        total_tickets=len(rows),
        open_tickets=by_status.get("open", 0) + by_status.get("assigned", 0),
        in_progress_tickets=by_status.get("in_progress", 0),
        waiting_tickets=by_status.get("waiting", 0),
        resolved_tickets=by_status.get("resolved", 0),
        closed_tickets=by_status.get("closed", 0),
        escalated_tickets=sum(1 for t in rows if t.is_escalated),
        avg_resolution_hours=avg_hrs,
        integration_disclaimer=HD_DISCLAIMER,
    )


async def list_sla_policies(
    session: AsyncSession, *, tenant: TenantContext
) -> list[HelpdeskSLAPolicy]:
    rows = (
        (
            await session.execute(
                select(HelpdeskSLAPolicy)
                .where(HelpdeskSLAPolicy.organization_id == tenant.organization_id)
                .order_by(HelpdeskSLAPolicy.priority.asc())
            )
        )
        .scalars()
        .all()
    )
    return list(rows)


async def create_sla_policy(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HelpdeskSLACreate,
    ip_address: str,
) -> HelpdeskSLAPolicy:
    pol = HelpdeskSLAPolicy(
        organization_id=tenant.organization_id,
        name=payload.name.strip(),
        priority=payload.priority,
        first_response_minutes=payload.first_response_minutes,
        resolution_minutes=payload.resolution_minutes,
    )
    session.add(pol)
    await session.flush()
    await record_audit_event(
        session,
        action="helpdesk.sla.create",
        entity_type="helpdesk_sla_policy",
        entity_id=str(pol.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"name": pol.name, "priority": pol.priority},
    )
    await session.commit()
    await session.refresh(pol)
    return pol


async def list_escalation_rules(
    session: AsyncSession, *, tenant: TenantContext
) -> list[HelpdeskEscalationRule]:
    rows = (
        (
            await session.execute(
                select(HelpdeskEscalationRule).where(
                    HelpdeskEscalationRule.organization_id == tenant.organization_id
                )
            )
        )
        .scalars()
        .all()
    )
    return list(rows)


async def create_escalation_rule(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HelpdeskEscalationCreate,
    ip_address: str,
) -> HelpdeskEscalationRule:
    rule = HelpdeskEscalationRule(
        organization_id=tenant.organization_id,
        name=payload.name.strip(),
        priority=payload.priority,
        escalate_after_minutes=payload.escalate_after_minutes,
        target_role_slug=payload.target_role_slug.strip(),
    )
    session.add(rule)
    await session.flush()
    await record_audit_event(
        session,
        action="helpdesk.escalation_rule.create",
        entity_type="helpdesk_escalation_rule",
        entity_id=str(rule.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"name": rule.name},
    )
    await session.commit()
    await session.refresh(rule)
    return rule


async def _load_ticket(
    session: AsyncSession, org_id: uuid.UUID, ticket_id: uuid.UUID
) -> HelpdeskTicket:
    t = (
        await session.execute(
            select(HelpdeskTicket)
            .where(HelpdeskTicket.id == ticket_id, HelpdeskTicket.organization_id == org_id)
            .options(
                selectinload(HelpdeskTicket.customer),
                selectinload(HelpdeskTicket.company),
                selectinload(HelpdeskTicket.assignee),
            )
        )
    ).scalar_one_or_none()
    if t is None:
        raise NotFoundError("Support ticket was not found.")
    return t


async def list_tickets(
    session: AsyncSession, *, tenant: TenantContext, status_filter: str | None = None
) -> list[HelpdeskTicketRead]:
    stmt = (
        select(HelpdeskTicket)
        .where(HelpdeskTicket.organization_id == tenant.organization_id)
        .options(
            selectinload(HelpdeskTicket.customer),
            selectinload(HelpdeskTicket.company),
            selectinload(HelpdeskTicket.assignee),
        )
        .order_by(HelpdeskTicket.created_at.desc())
    )
    if status_filter:
        stmt = stmt.where(HelpdeskTicket.status == status_filter)
    rows = (await session.execute(stmt)).scalars().all()
    return [_ticket_to_read(t) for t in rows]


async def create_ticket(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HelpdeskTicketCreate,
    ip_address: str,
) -> HelpdeskTicketRead:
    org_id = tenant.organization_id
    if payload.customer_id is not None:
        ok = (
            await session.execute(
                select(ERPCustomer.id).where(
                    ERPCustomer.id == payload.customer_id, ERPCustomer.organization_id == org_id
                )
            )
        ).scalar_one_or_none()
        if ok is None:
            raise ValidationError("Customer does not belong to this organization.")
    if payload.contact_id is not None:
        ok = (
            await session.execute(
                select(CRMContact.id).where(
                    CRMContact.id == payload.contact_id, CRMContact.organization_id == org_id
                )
            )
        ).scalar_one_or_none()
        if ok is None:
            raise ValidationError("Contact does not belong to this organization.")
    if payload.company_id is not None:
        ok = (
            await session.execute(
                select(CRMCompany.id).where(
                    CRMCompany.id == payload.company_id, CRMCompany.organization_id == org_id
                )
            )
        ).scalar_one_or_none()
        if ok is None:
            raise ValidationError("Company does not belong to this organization.")
    if payload.assignee_user_id is not None:
        await ensure_active_org_member(
            session, organization_id=org_id, user_id=payload.assignee_user_id
        )

    sla = (
        await session.execute(
            select(HelpdeskSLAPolicy)
            .where(
                HelpdeskSLAPolicy.organization_id == org_id,
                HelpdeskSLAPolicy.priority == payload.priority,
                HelpdeskSLAPolicy.is_active.is_(True),
            )
            .limit(1)
        )
    ).scalar_one_or_none()
    now = datetime.now(UTC)
    t = HelpdeskTicket(
        organization_id=org_id,
        ticket_number=_gen_ref("TKT"),
        subject=payload.subject.strip(),
        description=payload.description.strip(),
        category=payload.category.strip(),
        priority=payload.priority,
        status="assigned" if payload.assignee_user_id else "open",
        customer_id=payload.customer_id,
        contact_id=payload.contact_id,
        company_id=payload.company_id,
        assignee_user_id=payload.assignee_user_id,
        sla_policy_id=sla.id if sla else None,
        first_response_due_at=(now + timedelta(minutes=sla.first_response_minutes))
        if sla
        else None,
        resolution_due_at=(now + timedelta(minutes=sla.resolution_minutes)) if sla else None,
        created_by_user_id=tenant.user_id,
    )
    session.add(t)
    await session.flush()
    session.add(
        HelpdeskTicketHistory(
            organization_id=org_id,
            ticket_id=t.id,
            actor_user_id=tenant.user_id,
            event_type="created",
            to_value=t.status,
            summary=f"Ticket {t.ticket_number} created ({t.priority})",
        )
    )
    # Cross-module CRM interaction history (Workflow G)
    if t.company_id is not None:
        session.add(
            CRMInteraction(
                organization_id=org_id,
                entity_type="company",
                entity_id=t.company_id,
                interaction_type="note",
                subject=f"Support ticket opened: {t.ticket_number}",
                body=t.subject,
                actor_user_id=tenant.user_id,
            )
        )
    elif t.contact_id is not None:
        session.add(
            CRMInteraction(
                organization_id=org_id,
                entity_type="contact",
                entity_id=t.contact_id,
                interaction_type="note",
                subject=f"Support ticket opened: {t.ticket_number}",
                body=t.subject,
                actor_user_id=tenant.user_id,
            )
        )
    await record_audit_event(
        session,
        action="helpdesk.ticket.create",
        entity_type="helpdesk_ticket",
        entity_id=str(t.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"ticket_number": t.ticket_number, "priority": t.priority},
    )
    await dispatch_workflow_event(
        session,
        organization_id=org_id,
        event_type="helpdesk.ticket.created",
        event_id=str(t.id),
        payload={"ticket_id": str(t.id), "ticket_number": t.ticket_number, "priority": t.priority},
        tenant=tenant,
    )
    await session.commit()
    return _ticket_to_read(await _load_ticket(session, org_id, t.id))


async def get_ticket_detail(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    ticket_id: uuid.UUID,
    customer_view_only: bool = False,
) -> HelpdeskTicketDetailRead:
    t = await _load_ticket(session, tenant.organization_id, ticket_id)
    include_internal = not customer_view_only and "helpdesk.internal_notes" in tenant.permissions
    cmt_stmt = (
        select(HelpdeskTicketComment)
        .where(
            HelpdeskTicketComment.organization_id == tenant.organization_id,
            HelpdeskTicketComment.ticket_id == t.id,
        )
        .options(selectinload(HelpdeskTicketComment.author))
        .order_by(HelpdeskTicketComment.created_at.asc())
    )
    if not include_internal:
        cmt_stmt = cmt_stmt.where(HelpdeskTicketComment.is_internal.is_(False))
    cmts = (await session.execute(cmt_stmt)).scalars().all()

    att_stmt = (
        select(HelpdeskTicketAttachment)
        .where(
            HelpdeskTicketAttachment.organization_id == tenant.organization_id,
            HelpdeskTicketAttachment.ticket_id == t.id,
        )
        .order_by(HelpdeskTicketAttachment.created_at.asc())
    )
    if not include_internal:
        att_stmt = att_stmt.where(HelpdeskTicketAttachment.is_internal.is_(False))
    atts = (await session.execute(att_stmt)).scalars().all()

    hist = (
        (
            await session.execute(
                select(HelpdeskTicketHistory)
                .where(
                    HelpdeskTicketHistory.organization_id == tenant.organization_id,
                    HelpdeskTicketHistory.ticket_id == t.id,
                )
                .order_by(HelpdeskTicketHistory.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    base = _ticket_to_read(t)
    return HelpdeskTicketDetailRead(
        **base.model_dump(),
        comments=[
            HelpdeskCommentRead(
                id=c.id,
                ticket_id=c.ticket_id,
                author_user_id=c.author_user_id,
                author_name=c.author.full_name if c.author else "User",
                body=c.body,
                is_internal=c.is_internal,
                created_at=c.created_at,
            )
            for c in cmts
        ],
        attachments=[HelpdeskAttachmentRead.model_validate(a, from_attributes=True) for a in atts],
        history=[HelpdeskHistoryRead.model_validate(h, from_attributes=True) for h in hist],
    )


async def update_ticket(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    ticket_id: uuid.UUID,
    payload: HelpdeskTicketUpdate,
    ip_address: str,
) -> HelpdeskTicketRead:
    org_id = tenant.organization_id
    t = await _load_ticket(session, org_id, ticket_id)
    now = datetime.now(UTC)

    if payload.status is not None and payload.status != t.status:
        allowed = _VALID_TICKET_TRANSITIONS.get(t.status, set())
        if payload.status not in allowed:
            raise ConflictError(
                f"Invalid ticket transition from '{t.status}' to '{payload.status}'."
            )
        old = t.status
        t.status = payload.status
        if t.status == "resolved":
            t.resolved_at = now
            if t.company_id is not None:
                session.add(
                    CRMInteraction(
                        organization_id=org_id,
                        entity_type="company",
                        entity_id=t.company_id,
                        interaction_type="note",
                        subject=f"Support ticket resolved: {t.ticket_number}",
                        body=t.subject,
                        actor_user_id=tenant.user_id,
                    )
                )
        elif t.status == "closed":
            t.closed_at = now
        elif t.status == "open" and old in {"resolved", "closed"}:
            t.resolved_at = None
            t.closed_at = None
        session.add(
            HelpdeskTicketHistory(
                organization_id=org_id,
                ticket_id=t.id,
                actor_user_id=tenant.user_id,
                event_type="reopened"
                if old in {"resolved", "closed"} and t.status == "open"
                else "status_change",
                from_value=old,
                to_value=t.status,
                summary=f"Status changed from {old} to {t.status}",
            )
        )

    if "assignee_user_id" in payload.model_fields_set:
        if payload.assignee_user_id is not None:
            await ensure_active_org_member(
                session, organization_id=org_id, user_id=payload.assignee_user_id
            )
        t.assignee_user_id = payload.assignee_user_id
        session.add(
            HelpdeskTicketHistory(
                organization_id=org_id,
                ticket_id=t.id,
                actor_user_id=tenant.user_id,
                event_type="assigned",
                to_value=str(payload.assignee_user_id or ""),
                summary="Ticket assignee updated",
            )
        )
    if payload.priority is not None:
        t.priority = payload.priority
    if payload.category is not None:
        t.category = payload.category.strip()
    if payload.escalate is True and not t.is_escalated:
        t.is_escalated = True
        t.escalated_at = now
        session.add(
            HelpdeskTicketHistory(
                organization_id=org_id,
                ticket_id=t.id,
                actor_user_id=tenant.user_id,
                event_type="escalated",
                to_value="escalated",
                summary="Ticket escalated for urgent management review",
            )
        )
        await dispatch_workflow_event(
            session,
            organization_id=org_id,
            event_type="helpdesk.ticket.escalated",
            event_id=str(t.id),
            payload={"ticket_id": str(t.id), "ticket_number": t.ticket_number},
            tenant=tenant,
        )

    await record_audit_event(
        session,
        action="helpdesk.ticket.update",
        entity_type="helpdesk_ticket",
        entity_id=str(t.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "ticket_number": t.ticket_number,
            "status": t.status,
            "escalated": t.is_escalated,
        },
    )
    await session.commit()
    return _ticket_to_read(await _load_ticket(session, org_id, t.id))


async def add_ticket_comment(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    ticket_id: uuid.UUID,
    payload: HelpdeskCommentCreate,
    ip_address: str,
) -> HelpdeskCommentRead:
    if payload.is_internal and "helpdesk.internal_notes" not in tenant.permissions:
        raise AuthorizationError("Posting internal notes requires helpdesk.internal_notes.")
    t = await _load_ticket(session, tenant.organization_id, ticket_id)
    cmt = HelpdeskTicketComment(
        organization_id=tenant.organization_id,
        ticket_id=t.id,
        author_user_id=tenant.user_id,
        body=payload.body.strip(),
        is_internal=payload.is_internal,
    )
    if not payload.is_internal and t.first_responded_at is None:
        t.first_responded_at = datetime.now(UTC)
    session.add(cmt)
    await session.flush()
    # Audit log intentionally omits comment body so internal notes don't leak into audit stream
    await record_audit_event(
        session,
        action="helpdesk.ticket.comment",
        entity_type="helpdesk_ticket",
        entity_id=str(t.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"ticket_number": t.ticket_number, "is_internal": cmt.is_internal},
    )
    await session.commit()
    loaded = (
        await session.execute(
            select(HelpdeskTicketComment)
            .where(HelpdeskTicketComment.id == cmt.id)
            .options(selectinload(HelpdeskTicketComment.author))
        )
    ).scalar_one()
    return HelpdeskCommentRead(
        id=loaded.id,
        ticket_id=loaded.ticket_id,
        author_user_id=loaded.author_user_id,
        author_name=loaded.author.full_name if loaded.author else "User",
        body=loaded.body,
        is_internal=loaded.is_internal,
        created_at=loaded.created_at,
    )


async def upload_ticket_attachment(
    session: AsyncSession,
    *,
    settings: Settings,
    tenant: TenantContext,
    ticket_id: uuid.UUID,
    is_internal: bool,
    filename: str,
    content_type: str | None,
    payload: bytes,
    ip_address: str,
) -> HelpdeskAttachmentRead:
    if is_internal and "helpdesk.internal_notes" not in tenant.permissions:
        raise AuthorizationError("Internal attachments require helpdesk.internal_notes.")
    await _load_ticket(session, tenant.organization_id, ticket_id)
    stored = save_tenant_file(
        settings=settings,
        organization_id=tenant.organization_id,
        namespace="helpdesk_attachments",
        original_filename=filename,
        content_type=content_type,
        payload=payload,
    )
    att = HelpdeskTicketAttachment(
        organization_id=tenant.organization_id,
        ticket_id=ticket_id,
        is_internal=is_internal,
        filename=stored.safe_filename,
        mime_type=stored.mime_type,
        file_size_bytes=stored.size_bytes,
        sha256_hex=stored.sha256_hex,
        storage_key=stored.storage_key,
        uploaded_by_user_id=tenant.user_id,
    )
    session.add(att)
    await session.flush()
    await record_audit_event(
        session,
        action="helpdesk.attachment.upload",
        entity_type="helpdesk_ticket_attachment",
        entity_id=str(att.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"ticket_id": str(ticket_id), "is_internal": is_internal},
    )
    await session.commit()
    return HelpdeskAttachmentRead.model_validate(att, from_attributes=True)


async def download_ticket_attachment(
    session: AsyncSession,
    *,
    settings: Settings,
    tenant: TenantContext,
    attachment_id: uuid.UUID,
) -> tuple[HelpdeskTicketAttachment, bytes]:
    att = (
        await session.execute(
            select(HelpdeskTicketAttachment).where(
                HelpdeskTicketAttachment.id == attachment_id,
                HelpdeskTicketAttachment.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if att is None:
        raise NotFoundError("Attachment was not found.")
    if att.is_internal and "helpdesk.internal_notes" not in tenant.permissions:
        raise AuthorizationError("Internal attachment access denied.")
    return att, read_tenant_file(
        settings=settings, organization_id=tenant.organization_id, storage_key=att.storage_key
    )
