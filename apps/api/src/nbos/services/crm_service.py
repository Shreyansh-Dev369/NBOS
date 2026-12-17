"""CRM service: leads, ERP customer conversion, contacts, companies, deals, and follow-up tasks."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, time
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.errors import ConflictError, NotFoundError, ValidationError
from nbos.db.models import (
    CRMCompany,
    CRMContact,
    CRMDeal,
    CRMInteraction,
    CRMLead,
    CRMPipeline,
    CRMPipelineStage,
    ERPCustomer,
    Membership,
    Task,
    TaskLabelLink,
)
from nbos.db.repository import TenantContext, TenantScopedRepository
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
    CRMFollowUpTaskCreate,
    CRMInteractionCreate,
    CRMInteractionRead,
    CRMLeadConversionResponse,
    CRMLeadCreate,
    CRMLeadDetailRead,
    CRMLeadRead,
    CRMLeadUpdate,
    CRMPipelineRead,
    CRMPipelineStageRead,
    CRMStageAnalytics,
)
from nbos.schemas.tasks import TaskCreate, TaskRead
from nbos.services.audit_service import record_audit_event
from nbos.services.erp_service import find_or_create_customer_internal
from nbos.services.notification_service import create_notification
from nbos.services.task_service import _to_task_read, create_task_internal

_DEFAULT_STAGES: tuple[tuple[str, str, int, bool, bool], ...] = (
    ("prospecting", "Prospecting", 1, False, False),
    ("qualification", "Qualification", 2, False, False),
    ("proposal", "Proposal", 3, False, False),
    ("negotiation", "Negotiation", 4, False, False),
    ("closed_won", "Closed Won", 5, True, False),
    ("closed_lost", "Closed Lost", 6, False, True),
)


def _money(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


async def _validate_owner(
    session: AsyncSession, *, organization_id: uuid.UUID, user_id: uuid.UUID | None
) -> None:
    if user_id is None:
        return
    member = (
        await session.execute(
            select(Membership).where(
                Membership.organization_id == organization_id,
                Membership.user_id == user_id,
                Membership.status == "active",
            )
        )
    ).scalar_one_or_none()
    if member is None:
        raise ValidationError("Owner must be an active organization member.")


async def ensure_default_pipeline(
    session: AsyncSession, *, organization_id: uuid.UUID
) -> CRMPipeline:
    stmt = (
        select(CRMPipeline)
        .where(
            CRMPipeline.organization_id == organization_id,
            CRMPipeline.is_default.is_(True),
        )
        .options(selectinload(CRMPipeline.stages))
    )
    pipeline = (await session.execute(stmt)).scalar_one_or_none()
    if pipeline is not None:
        return pipeline

    pipeline = CRMPipeline(
        organization_id=organization_id,
        name="Standard Sales Pipeline",
        is_default=True,
    )
    session.add(pipeline)
    await session.flush()

    for code, name, order, is_won, is_lost in _DEFAULT_STAGES:
        session.add(
            CRMPipelineStage(
                organization_id=organization_id,
                pipeline_id=pipeline.id,
                code=code,
                name=name,
                sort_order=order,
                is_won=is_won,
                is_lost=is_lost,
            )
        )
    await session.flush()
    return (await session.execute(stmt)).scalar_one()


async def get_default_pipeline(
    session: AsyncSession, *, tenant: TenantContext
) -> CRMPipelineRead:
    pipeline = await ensure_default_pipeline(
        session, organization_id=tenant.organization_id
    )
    await session.commit()
    return CRMPipelineRead(
        id=pipeline.id,
        organization_id=pipeline.organization_id,
        name=pipeline.name,
        is_default=pipeline.is_default,
        stages=[
            CRMPipelineStageRead.model_validate(s, from_attributes=True)
            for s in pipeline.stages
        ],
    )


def _to_company_read(c: CRMCompany) -> CRMCompanyRead:
    return CRMCompanyRead(
        id=c.id,
        organization_id=c.organization_id,
        name=c.name,
        industry=c.industry,
        website=c.website,
        phone=c.phone,
        owner_user_id=c.owner_user_id,
        owner_name=c.owner.full_name if c.owner else None,
        notes=c.notes,
        created_at=c.created_at,
    )


def _to_contact_read(c: CRMContact) -> CRMContactRead:
    return CRMContactRead(
        id=c.id,
        organization_id=c.organization_id,
        company_id=c.company_id,
        company_name=c.company.name if c.company else None,
        erp_customer_id=c.erp_customer_id,
        first_name=c.first_name,
        last_name=c.last_name,
        email=c.email,
        phone=c.phone,
        job_title=c.job_title,
        owner_user_id=c.owner_user_id,
        owner_name=c.owner.full_name if c.owner else None,
        notes=c.notes,
        created_at=c.created_at,
    )


def _to_lead_read(lead: CRMLead) -> CRMLeadRead:
    return CRMLeadRead(
        id=lead.id,
        organization_id=lead.organization_id,
        full_name=lead.full_name,
        email=lead.email,
        phone=lead.phone,
        company_name=lead.company_name,
        source=lead.source,
        status=lead.status,
        owner_user_id=lead.owner_user_id,
        owner_name=lead.owner.full_name if lead.owner else None,
        notes=lead.notes,
        converted_at=lead.converted_at,
        converted_contact_id=lead.converted_contact_id,
        converted_company_id=lead.converted_company_id,
        converted_erp_customer_id=lead.converted_erp_customer_id,
        created_at=lead.created_at,
        updated_at=lead.updated_at,
    )


def _to_deal_read(d: CRMDeal) -> CRMDealRead:
    contact_name = None
    if d.contact is not None:
        contact_name = f"{d.contact.first_name} {d.contact.last_name}".strip()
    return CRMDealRead(
        id=d.id,
        organization_id=d.organization_id,
        title=d.title,
        pipeline_id=d.pipeline_id,
        stage_id=d.stage_id,
        stage_code=d.stage.code,
        stage_name=d.stage.name,
        company_id=d.company_id,
        company_name=d.company.name if d.company else None,
        contact_id=d.contact_id,
        contact_name=contact_name,
        owner_user_id=d.owner_user_id,
        owner_name=d.owner.full_name if d.owner else None,
        value_amount=d.value_amount,
        currency=d.currency,
        expected_close_date=d.expected_close_date,
        status=d.status,
        closed_at=d.closed_at,
        notes=d.notes,
        created_at=d.created_at,
        updated_at=d.updated_at,
    )


async def _load_entity_interactions_and_tasks(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    entity_type: str,
    entity_id: uuid.UUID,
) -> tuple[list[CRMInteractionRead], list[TaskRead]]:
    interactions = (
        await session.execute(
            select(CRMInteraction)
            .where(
                CRMInteraction.organization_id == organization_id,
                CRMInteraction.entity_type == entity_type,
                CRMInteraction.entity_id == entity_id,
            )
            .options(selectinload(CRMInteraction.actor))
            .order_by(CRMInteraction.occurred_at.desc())
        )
    ).scalars().all()

    tasks = (
        await session.execute(
            select(Task)
            .where(
                Task.organization_id == organization_id,
                Task.source_module == "crm",
                Task.source_entity_type == entity_type,
                Task.source_entity_id == entity_id,
            )
            .options(
                selectinload(Task.assignee),
                selectinload(Task.label_links).selectinload(TaskLabelLink.label),
            )
            .order_by(Task.created_at.desc())
        )
    ).scalars().all()

    return (
        [
            CRMInteractionRead(
                id=i.id,
                entity_type=i.entity_type,
                entity_id=i.entity_id,
                interaction_type=i.interaction_type,
                subject=i.subject,
                body=i.body,
                actor_user_id=i.actor_user_id,
                actor_name=i.actor.full_name if i.actor else "System",
                occurred_at=i.occurred_at,
            )
            for i in interactions
        ],
        [_to_task_read(t) for t in tasks],
    )


# ---- Companies & Contacts ----


async def list_companies(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[CRMCompanyRead], int]:
    stmt = (
        select(CRMCompany)
        .where(CRMCompany.organization_id == tenant.organization_id)
        .options(selectinload(CRMCompany.owner))
    )
    count_stmt = select(func.count(CRMCompany.id)).where(
        CRMCompany.organization_id == tenant.organization_id
    )
    if search and search.strip():
        pat = f"%{search.strip()}%"
        cond = or_(CRMCompany.name.ilike(pat), CRMCompany.industry.ilike(pat))
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)
    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(
            stmt.order_by(CRMCompany.created_at.desc()).limit(limit).offset(offset)
        )
    ).scalars().all()
    return [_to_company_read(r) for r in rows], total


async def create_company(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: CRMCompanyCreate,
    ip_address: str,
) -> CRMCompanyRead:
    owner_id = payload.owner_user_id or tenant.user_id
    await _validate_owner(
        session, organization_id=tenant.organization_id, user_id=owner_id
    )
    company = CRMCompany(
        organization_id=tenant.organization_id,
        name=payload.name.strip(),
        industry=payload.industry.strip(),
        website=payload.website.strip(),
        phone=payload.phone.strip(),
        owner_user_id=owner_id,
        notes=payload.notes.strip(),
    )
    session.add(company)
    await session.flush()
    await record_audit_event(
        session,
        action="crm.company.create",
        entity_type="crm_company",
        entity_id=str(company.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
    )
    await session.commit()
    loaded = (
        await session.execute(
            select(CRMCompany)
            .where(CRMCompany.id == company.id)
            .options(selectinload(CRMCompany.owner))
        )
    ).scalar_one()
    return _to_company_read(loaded)


async def list_contacts(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[CRMContactRead], int]:
    stmt = (
        select(CRMContact)
        .where(CRMContact.organization_id == tenant.organization_id)
        .options(selectinload(CRMContact.company), selectinload(CRMContact.owner))
    )
    count_stmt = select(func.count(CRMContact.id)).where(
        CRMContact.organization_id == tenant.organization_id
    )
    if search and search.strip():
        pat = f"%{search.strip()}%"
        cond = or_(
            CRMContact.first_name.ilike(pat),
            CRMContact.last_name.ilike(pat),
            CRMContact.email.ilike(pat),
        )
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)
    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(
            stmt.order_by(CRMContact.created_at.desc()).limit(limit).offset(offset)
        )
    ).scalars().all()
    return [_to_contact_read(r) for r in rows], total


async def create_contact(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: CRMContactCreate,
    ip_address: str,
) -> CRMContactRead:
    owner_id = payload.owner_user_id or tenant.user_id
    await _validate_owner(
        session, organization_id=tenant.organization_id, user_id=owner_id
    )
    if payload.company_id is not None:
        comp = await TenantScopedRepository(session, CRMCompany).get_by_id(
            tenant, payload.company_id
        )
        if comp is None:
            raise ValidationError("Company does not belong to this organization.")
    if payload.erp_customer_id is not None:
        cust = await TenantScopedRepository(session, ERPCustomer).get_by_id(
            tenant, payload.erp_customer_id
        )
        if cust is None:
            raise ValidationError("Customer does not belong to this organization.")

    contact = CRMContact(
        organization_id=tenant.organization_id,
        company_id=payload.company_id,
        erp_customer_id=payload.erp_customer_id,
        first_name=payload.first_name.strip(),
        last_name=payload.last_name.strip(),
        email=payload.email.strip().lower(),
        phone=payload.phone.strip(),
        job_title=payload.job_title.strip(),
        owner_user_id=owner_id,
        notes=payload.notes.strip(),
    )
    session.add(contact)
    await session.flush()
    await record_audit_event(
        session,
        action="crm.contact.create",
        entity_type="crm_contact",
        entity_id=str(contact.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
    )
    await session.commit()
    loaded = (
        await session.execute(
            select(CRMContact)
            .where(CRMContact.id == contact.id)
            .options(selectinload(CRMContact.company), selectinload(CRMContact.owner))
        )
    ).scalar_one()
    return _to_contact_read(loaded)


# ---- Leads & Transactional Conversion ----


async def list_leads(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    status: str | None = None,
    source: str | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[CRMLeadRead], int]:
    stmt = (
        select(CRMLead)
        .where(CRMLead.organization_id == tenant.organization_id)
        .options(selectinload(CRMLead.owner))
    )
    count_stmt = select(func.count(CRMLead.id)).where(
        CRMLead.organization_id == tenant.organization_id
    )
    filters = []
    if status:
        filters.append(CRMLead.status == status)
    if source:
        filters.append(CRMLead.source == source)
    if search and search.strip():
        pat = f"%{search.strip()}%"
        filters.append(
            or_(
                CRMLead.full_name.ilike(pat),
                CRMLead.email.ilike(pat),
                CRMLead.company_name.ilike(pat),
            )
        )
    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(
            stmt.order_by(CRMLead.created_at.desc()).limit(limit).offset(offset)
        )
    ).scalars().all()
    return [_to_lead_read(r) for r in rows], total


async def create_lead(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: CRMLeadCreate,
    ip_address: str,
) -> CRMLeadRead:
    owner_id = payload.owner_user_id or tenant.user_id
    await _validate_owner(
        session, organization_id=tenant.organization_id, user_id=owner_id
    )
    lead = CRMLead(
        organization_id=tenant.organization_id,
        full_name=payload.full_name.strip(),
        email=payload.email.strip().lower(),
        phone=payload.phone.strip(),
        company_name=payload.company_name.strip(),
        source=payload.source,
        status=payload.status,
        owner_user_id=owner_id,
        notes=payload.notes.strip(),
    )
    session.add(lead)
    await session.flush()

    if owner_id != tenant.user_id:
        await create_notification(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=owner_id,
            category="crm",
            title=f"Lead assigned: {lead.full_name}",
            body=lead.company_name or lead.source,
            action_url="/app/crm",
            required_permission="crm.read",
        )

    await record_audit_event(
        session,
        action="crm.lead.create",
        entity_type="crm_lead",
        entity_id=str(lead.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"source": lead.source},
    )
    await session.commit()
    loaded = (
        await session.execute(
            select(CRMLead).where(CRMLead.id == lead.id).options(selectinload(CRMLead.owner))
        )
    ).scalar_one()
    return _to_lead_read(loaded)


async def get_lead_detail(
    session: AsyncSession, *, tenant: TenantContext, lead_id: uuid.UUID
) -> CRMLeadDetailRead:
    lead = (
        await session.execute(
            select(CRMLead)
            .where(CRMLead.id == lead_id, CRMLead.organization_id == tenant.organization_id)
            .options(selectinload(CRMLead.owner))
        )
    ).scalar_one_or_none()
    if lead is None:
        raise NotFoundError("Lead was not found.")
    interactions, tasks = await _load_entity_interactions_and_tasks(
        session,
        organization_id=tenant.organization_id,
        entity_type="lead",
        entity_id=lead.id,
    )
    return CRMLeadDetailRead(
        **_to_lead_read(lead).model_dump(),
        interactions=interactions,
        tasks=tasks,
    )


async def update_lead(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    lead_id: uuid.UUID,
    payload: CRMLeadUpdate,
    ip_address: str,
) -> CRMLeadRead:
    lead = await TenantScopedRepository(session, CRMLead).get_by_id(tenant, lead_id)
    if lead is None:
        raise NotFoundError("Lead was not found.")

    if payload.owner_user_id is not None:
        await _validate_owner(
            session,
            organization_id=tenant.organization_id,
            user_id=payload.owner_user_id,
        )
        lead.owner_user_id = payload.owner_user_id
    for field in ("full_name", "phone", "company_name", "source", "notes"):
        val = getattr(payload, field)
        if val is not None:
            setattr(lead, field, val.strip() if isinstance(val, str) else val)
    if payload.email is not None:
        lead.email = payload.email.strip().lower()
    if payload.status is not None:
        if lead.status == "converted" and payload.status != "converted":
            raise ConflictError("Converted leads cannot revert to an unconverted status.")
        lead.status = payload.status

    await record_audit_event(
        session,
        action="crm.lead.update",
        entity_type="crm_lead",
        entity_id=str(lead.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
    )
    await session.commit()
    loaded = (
        await session.execute(
            select(CRMLead).where(CRMLead.id == lead.id).options(selectinload(CRMLead.owner))
        )
    ).scalar_one()
    return _to_lead_read(loaded)


async def convert_lead(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    lead_id: uuid.UUID,
    ip_address: str,
) -> CRMLeadConversionResponse:
    """Idempotently convert a lead into CRMCompany + CRMContact + canonical ERPCustomer."""
    lead = (
        await session.execute(
            select(CRMLead)
            .where(CRMLead.id == lead_id, CRMLead.organization_id == tenant.organization_id)
            .options(selectinload(CRMLead.owner))
        )
    ).scalar_one_or_none()
    if lead is None:
        raise NotFoundError("Lead was not found.")
    if lead.status == "disqualified":
        raise ConflictError("Disqualified leads cannot be converted.")

    if lead.status == "converted" and lead.converted_contact_id and lead.converted_erp_customer_id:
        existing_contact = (
            await session.execute(
                select(CRMContact)
                .where(CRMContact.id == lead.converted_contact_id)
                .options(selectinload(CRMContact.company), selectinload(CRMContact.owner))
            )
        ).scalar_one()
        existing_company = (
            (
                await session.execute(
                    select(CRMCompany)
                    .where(CRMCompany.id == lead.converted_company_id)
                    .options(selectinload(CRMCompany.owner))
                )
            ).scalar_one_or_none()
            if lead.converted_company_id
            else None
        )
        return CRMLeadConversionResponse(
            lead=_to_lead_read(lead),
            contact=_to_contact_read(existing_contact),
            company=_to_company_read(existing_company) if existing_company else None,
            erp_customer_id=lead.converted_erp_customer_id,
            already_converted=True,
        )

    company: CRMCompany | None = None
    if lead.company_name.strip():
        comp_name = lead.company_name.strip()
        company = (
            await session.execute(
                select(CRMCompany)
                .where(
                    CRMCompany.organization_id == tenant.organization_id,
                    func.lower(CRMCompany.name) == comp_name.lower(),
                )
                .options(selectinload(CRMCompany.owner))
            )
        ).scalar_one_or_none()
        if company is None:
            company = CRMCompany(
                organization_id=tenant.organization_id,
                name=comp_name,
                owner_user_id=lead.owner_user_id or tenant.user_id,
            )
            session.add(company)
            await session.flush()

    erp_customer = await find_or_create_customer_internal(
        session,
        organization_id=tenant.organization_id,
        name=lead.full_name,
        email=lead.email,
        phone=lead.phone,
        company_name=lead.company_name,
    )

    contact: CRMContact | None = None
    if lead.email:
        contact = (
            await session.execute(
                select(CRMContact)
                .where(
                    CRMContact.organization_id == tenant.organization_id,
                    func.lower(CRMContact.email) == lead.email.lower(),
                )
                .options(selectinload(CRMContact.company), selectinload(CRMContact.owner))
            )
        ).scalar_one_or_none()
    if contact is None:
        parts = lead.full_name.strip().split(" ", 1)
        contact = CRMContact(
            organization_id=tenant.organization_id,
            company_id=company.id if company else None,
            erp_customer_id=erp_customer.id,
            first_name=parts[0],
            last_name=parts[1] if len(parts) > 1 else "",
            email=lead.email,
            phone=lead.phone,
            owner_user_id=lead.owner_user_id or tenant.user_id,
            notes=lead.notes,
        )
        session.add(contact)
        await session.flush()
    elif contact.erp_customer_id is None:
        contact.erp_customer_id = erp_customer.id

    lead.status = "converted"
    lead.converted_at = datetime.now(UTC)
    lead.converted_contact_id = contact.id
    lead.converted_company_id = company.id if company else None
    lead.converted_erp_customer_id = erp_customer.id

    session.add(
        CRMInteraction(
            organization_id=tenant.organization_id,
            entity_type="lead",
            entity_id=lead.id,
            interaction_type="note",
            subject="Lead converted to Customer & Contact",
            body=f"ERP Customer Code: {erp_customer.customer_code}",
            actor_user_id=tenant.user_id,
        )
    )
    await record_audit_event(
        session,
        action="crm.lead.convert",
        entity_type="crm_lead",
        entity_id=str(lead.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "contact_id": str(contact.id),
            "erp_customer_id": str(erp_customer.id),
        },
    )
    await session.commit()

    loaded_lead = (
        await session.execute(
            select(CRMLead).where(CRMLead.id == lead.id).options(selectinload(CRMLead.owner))
        )
    ).scalar_one()
    loaded_contact = (
        await session.execute(
            select(CRMContact)
            .where(CRMContact.id == contact.id)
            .options(selectinload(CRMContact.company), selectinload(CRMContact.owner))
        )
    ).scalar_one()
    loaded_company = (
        (
            await session.execute(
                select(CRMCompany)
                .where(CRMCompany.id == company.id)
                .options(selectinload(CRMCompany.owner))
            )
        ).scalar_one()
        if company
        else None
    )
    return CRMLeadConversionResponse(
        lead=_to_lead_read(loaded_lead),
        contact=_to_contact_read(loaded_contact),
        company=_to_company_read(loaded_company) if loaded_company else None,
        erp_customer_id=erp_customer.id,
        already_converted=False,
    )


# ---- Deals & Pipeline ----


async def list_deals(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    stage_id: uuid.UUID | None = None,
    status: str | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[CRMDealRead], int]:
    stmt = (
        select(CRMDeal)
        .where(CRMDeal.organization_id == tenant.organization_id)
        .options(
            selectinload(CRMDeal.stage),
            selectinload(CRMDeal.company),
            selectinload(CRMDeal.contact),
            selectinload(CRMDeal.owner),
        )
    )
    count_stmt = select(func.count(CRMDeal.id)).where(
        CRMDeal.organization_id == tenant.organization_id
    )
    filters = []
    if stage_id:
        filters.append(CRMDeal.stage_id == stage_id)
    if status:
        filters.append(CRMDeal.status == status)
    if search and search.strip():
        filters.append(CRMDeal.title.ilike(f"%{search.strip()}%"))
    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(
            stmt.order_by(CRMDeal.created_at.desc()).limit(limit).offset(offset)
        )
    ).scalars().all()
    return [_to_deal_read(r) for r in rows], total


async def create_deal(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: CRMDealCreate,
    ip_address: str,
) -> CRMDealRead:
    pipeline = await ensure_default_pipeline(
        session, organization_id=tenant.organization_id
    )
    owner_id = payload.owner_user_id or tenant.user_id
    await _validate_owner(
        session, organization_id=tenant.organization_id, user_id=owner_id
    )

    stage: CRMPipelineStage | None = None
    if payload.stage_id is not None:
        stage = (
            await session.execute(
                select(CRMPipelineStage).where(
                    CRMPipelineStage.id == payload.stage_id,
                    CRMPipelineStage.organization_id == tenant.organization_id,
                )
            )
        ).scalar_one_or_none()
        if stage is None:
            raise ValidationError("Pipeline stage does not belong to this organization.")
    else:
        stage = pipeline.stages[0]

    if (
        payload.company_id is not None
        and await TenantScopedRepository(session, CRMCompany).get_by_id(
            tenant, payload.company_id
        )
        is None
    ):
        raise ValidationError("Company does not belong to this organization.")
    if (
        payload.contact_id is not None
        and await TenantScopedRepository(session, CRMContact).get_by_id(
            tenant, payload.contact_id
        )
        is None
    ):
        raise ValidationError("Contact does not belong to this organization.")

    deal_status = "won" if stage.is_won else "lost" if stage.is_lost else "open"
    deal = CRMDeal(
        organization_id=tenant.organization_id,
        title=payload.title.strip(),
        pipeline_id=stage.pipeline_id,
        stage_id=stage.id,
        company_id=payload.company_id,
        contact_id=payload.contact_id,
        owner_user_id=owner_id,
        value_amount=_money(payload.value_amount),
        currency=payload.currency.upper(),
        expected_close_date=payload.expected_close_date,
        status=deal_status,
        closed_at=datetime.now(UTC) if deal_status != "open" else None,
        notes=payload.notes.strip(),
    )
    session.add(deal)
    await session.flush()

    await record_audit_event(
        session,
        action="crm.deal.create",
        entity_type="crm_deal",
        entity_id=str(deal.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"value_amount": str(deal.value_amount), "stage": stage.code},
    )
    await session.commit()

    loaded = (
        await session.execute(
            select(CRMDeal)
            .where(CRMDeal.id == deal.id)
            .options(
                selectinload(CRMDeal.stage),
                selectinload(CRMDeal.company),
                selectinload(CRMDeal.contact),
                selectinload(CRMDeal.owner),
            )
        )
    ).scalar_one()
    return _to_deal_read(loaded)


async def get_deal_detail(
    session: AsyncSession, *, tenant: TenantContext, deal_id: uuid.UUID
) -> CRMDealDetailRead:
    deal = (
        await session.execute(
            select(CRMDeal)
            .where(CRMDeal.id == deal_id, CRMDeal.organization_id == tenant.organization_id)
            .options(
                selectinload(CRMDeal.stage),
                selectinload(CRMDeal.company),
                selectinload(CRMDeal.contact),
                selectinload(CRMDeal.owner),
            )
        )
    ).scalar_one_or_none()
    if deal is None:
        raise NotFoundError("Deal was not found.")
    interactions, tasks = await _load_entity_interactions_and_tasks(
        session,
        organization_id=tenant.organization_id,
        entity_type="deal",
        entity_id=deal.id,
    )
    return CRMDealDetailRead(
        **_to_deal_read(deal).model_dump(),
        interactions=interactions,
        tasks=tasks,
    )


async def update_deal(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    deal_id: uuid.UUID,
    payload: CRMDealUpdate,
    ip_address: str,
) -> CRMDealRead:
    deal = (
        await session.execute(
            select(CRMDeal)
            .where(CRMDeal.id == deal_id, CRMDeal.organization_id == tenant.organization_id)
            .options(selectinload(CRMDeal.stage))
        )
    ).scalar_one_or_none()
    if deal is None:
        raise NotFoundError("Deal was not found.")

    if payload.title is not None:
        deal.title = payload.title.strip()
    if payload.notes is not None:
        deal.notes = payload.notes.strip()
    if payload.value_amount is not None:
        deal.value_amount = _money(payload.value_amount)
    if payload.expected_close_date is not None:
        deal.expected_close_date = payload.expected_close_date
    if payload.owner_user_id is not None:
        await _validate_owner(
            session,
            organization_id=tenant.organization_id,
            user_id=payload.owner_user_id,
        )
        deal.owner_user_id = payload.owner_user_id

    if payload.stage_id is not None and payload.stage_id != deal.stage_id:
        new_stage = (
            await session.execute(
                select(CRMPipelineStage).where(
                    CRMPipelineStage.id == payload.stage_id,
                    CRMPipelineStage.organization_id == tenant.organization_id,
                )
            )
        ).scalar_one_or_none()
        if new_stage is None:
            raise ValidationError("Target pipeline stage does not belong to this organization.")
        old_stage_name = deal.stage.name
        deal.stage_id = new_stage.id
        deal.pipeline_id = new_stage.pipeline_id
        if new_stage.is_won:
            deal.status = "won"
            deal.closed_at = datetime.now(UTC)
        elif new_stage.is_lost:
            deal.status = "lost"
            deal.closed_at = datetime.now(UTC)
        else:
            deal.status = "open"
            deal.closed_at = None

        session.add(
            CRMInteraction(
                organization_id=tenant.organization_id,
                entity_type="deal",
                entity_id=deal.id,
                interaction_type="note",
                subject=f"Stage moved: {old_stage_name} -> {new_stage.name}",
                body=f"Deal status: {deal.status}",
                actor_user_id=tenant.user_id,
            )
        )

    await record_audit_event(
        session,
        action="crm.deal.update",
        entity_type="crm_deal",
        entity_id=str(deal.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"status": deal.status},
    )
    await session.commit()

    loaded = (
        await session.execute(
            select(CRMDeal)
            .where(CRMDeal.id == deal.id)
            .options(
                selectinload(CRMDeal.stage),
                selectinload(CRMDeal.company),
                selectinload(CRMDeal.contact),
                selectinload(CRMDeal.owner),
            )
        )
    ).scalar_one()
    return _to_deal_read(loaded)


# ---- Interactions & Shared Follow-Up Tasks ----


async def _ensure_crm_entity_exists(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    entity_type: str,
    entity_id: uuid.UUID,
) -> str:
    if entity_type == "lead":
        obj = await TenantScopedRepository(session, CRMLead).get_by_id(tenant, entity_id)
        if obj is None:
            raise NotFoundError("Lead was not found.")
        return obj.full_name
    if entity_type == "deal":
        obj_d = await TenantScopedRepository(session, CRMDeal).get_by_id(tenant, entity_id)
        if obj_d is None:
            raise NotFoundError("Deal was not found.")
        return obj_d.title
    if entity_type == "contact":
        obj_c = await TenantScopedRepository(session, CRMContact).get_by_id(tenant, entity_id)
        if obj_c is None:
            raise NotFoundError("Contact was not found.")
        return obj_c.first_name
    if entity_type == "company":
        obj_co = await TenantScopedRepository(session, CRMCompany).get_by_id(tenant, entity_id)
        if obj_co is None:
            raise NotFoundError("Company was not found.")
        return obj_co.name
    raise ValidationError(f"Unsupported CRM entity type '{entity_type}'.")


async def add_interaction(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    entity_type: str,
    entity_id: uuid.UUID,
    payload: CRMInteractionCreate,
    ip_address: str,
) -> CRMInteractionRead:
    await _ensure_crm_entity_exists(
        session, tenant=tenant, entity_type=entity_type, entity_id=entity_id
    )
    inter = CRMInteraction(
        organization_id=tenant.organization_id,
        entity_type=entity_type,
        entity_id=entity_id,
        interaction_type=payload.interaction_type,
        subject=payload.subject.strip(),
        body=payload.body.strip(),
        actor_user_id=tenant.user_id,
    )
    session.add(inter)
    await session.flush()

    await record_audit_event(
        session,
        action="crm.interaction.create",
        entity_type=entity_type,
        entity_id=str(entity_id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"interaction_type": inter.interaction_type},
    )
    await session.commit()

    loaded = (
        await session.execute(
            select(CRMInteraction)
            .where(CRMInteraction.id == inter.id)
            .options(selectinload(CRMInteraction.actor))
        )
    ).scalar_one()
    return CRMInteractionRead(
        id=loaded.id,
        entity_type=loaded.entity_type,
        entity_id=loaded.entity_id,
        interaction_type=loaded.interaction_type,
        subject=loaded.subject,
        body=loaded.body,
        actor_user_id=loaded.actor_user_id,
        actor_name=loaded.actor.full_name if loaded.actor else "System",
        occurred_at=loaded.occurred_at,
    )


async def create_crm_followup_task(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    entity_type: str,
    entity_id: uuid.UUID,
    payload: CRMFollowUpTaskCreate,
    ip_address: str,
) -> TaskRead:
    entity_label = await _ensure_crm_entity_exists(
        session, tenant=tenant, entity_type=entity_type, entity_id=entity_id
    )
    task = await create_task_internal(
        session,
        tenant=tenant,
        payload=TaskCreate(
            title=payload.title,
            description=payload.description,
            priority=payload.priority,
            due_at=payload.due_at,
            assignee_user_id=payload.assignee_user_id or tenant.user_id,
            source_module="crm",
            source_entity_type=entity_type,
            source_entity_id=entity_id,
        ),
        ip_address=ip_address,
    )
    session.add(
        CRMInteraction(
            organization_id=tenant.organization_id,
            entity_type=entity_type,
            entity_id=entity_id,
            interaction_type="note",
            subject=f"Follow-up task scheduled: {task.title}",
            body=f"Linked to {entity_type} '{entity_label}'.",
            actor_user_id=tenant.user_id,
        )
    )
    await session.commit()

    loaded = (
        await session.execute(
            select(Task)
            .where(Task.id == task.id)
            .options(
                selectinload(Task.assignee),
                selectinload(Task.label_links).selectinload(TaskLabelLink.label),
            )
        )
    ).scalar_one()
    return _to_task_read(loaded)


async def get_crm_analytics(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    date_from: date | None = None,
    date_to: date | None = None,
) -> CRMAnalyticsSummary:
    pipeline = await ensure_default_pipeline(
        session, organization_id=tenant.organization_id
    )
    lead_stmt = select(CRMLead.status).where(
        CRMLead.organization_id == tenant.organization_id
    )
    deal_stmt = select(CRMDeal.stage_id, CRMDeal.status, CRMDeal.value_amount).where(
        CRMDeal.organization_id == tenant.organization_id
    )
    if date_from is not None:
        start_dt = datetime.combine(date_from, time.min, tzinfo=UTC)
        lead_stmt = lead_stmt.where(CRMLead.created_at >= start_dt)
        deal_stmt = deal_stmt.where(CRMDeal.created_at >= start_dt)
    if date_to is not None:
        end_dt = datetime.combine(date_to, time.max, tzinfo=UTC)
        lead_stmt = lead_stmt.where(CRMLead.created_at <= end_dt)
        deal_stmt = deal_stmt.where(CRMDeal.created_at <= end_dt)

    leads = (await session.execute(lead_stmt)).scalars().all()
    deals = (await session.execute(deal_stmt)).all()

    stage_stats = [
        CRMStageAnalytics(
            stage_id=s.id,
            stage_name=s.name,
            deal_count=sum(1 for d in deals if d.stage_id == s.id),
            total_value=_money(
                sum((d.value_amount for d in deals if d.stage_id == s.id), Decimal("0.00"))
            ),
        )
        for s in pipeline.stages
    ]

    await session.commit()
    return CRMAnalyticsSummary(
        total_leads=len(leads),
        qualified_leads=sum(1 for st in leads if st == "qualified"),
        converted_leads=sum(1 for st in leads if st == "converted"),
        open_deals_count=sum(1 for d in deals if d.status == "open"),
        open_pipeline_value=_money(
            sum((d.value_amount for d in deals if d.status == "open"), Decimal("0.00"))
        ),
        won_deals_count=sum(1 for d in deals if d.status == "won"),
        won_deals_value=_money(
            sum((d.value_amount for d in deals if d.status == "won"), Decimal("0.00"))
        ),
        stages=stage_stats,
    )
