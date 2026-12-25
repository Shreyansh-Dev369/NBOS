"""CRM service: leads, ERP customer conversion, contacts, companies, deals, and follow-up tasks."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from sqlalchemy.sql.elements import ColumnElement

from nbos.core.errors import (
    AuthorizationError,
    ConflictError,
    NotFoundError,
    ValidationError,
)
from nbos.db.models import (
    CRMCompany,
    CRMContact,
    CRMDeal,
    CRMInteraction,
    CRMLead,
    CRMPipeline,
    CRMPipelineStage,
    ERPCustomer,
    ERPProduct,
    InventoryReservation,
    Membership,
    Project,
    Task,
    TaskLabelLink,
    Warehouse,
)
from nbos.db.repository import TenantContext, TenantScopedRepository
from nbos.schemas.crm import (
    CRMActivityFeedRead,
    CRMAnalyticsSummary,
    CRMCompanyCreate,
    CRMCompanyDetailRead,
    CRMCompanyRead,
    CRMCompanyUpdate,
    CRMContactCreate,
    CRMContactDetailRead,
    CRMContactRead,
    CRMContactUpdate,
    CRMDealCreate,
    CRMDealCreateProjectRequest,
    CRMDealDetailRead,
    CRMDealLinkedProjectRead,
    CRMDealLinkedReservationRead,
    CRMDealRead,
    CRMDealUpdate,
    CRMFollowUpTaskCreate,
    CRMInteractionCreate,
    CRMInteractionRead,
    CRMLeadConversionResponse,
    CRMLeadConvertRequest,
    CRMLeadCreate,
    CRMLeadDetailRead,
    CRMLeadRead,
    CRMLeadUpdate,
    CRMPipelineRead,
    CRMPipelineStageRead,
    CRMStageAnalytics,
)
from nbos.schemas.projects import ProjectCreate, ProjectDetailRead
from nbos.schemas.tasks import TaskCreate, TaskRead
from nbos.services._helpers import (
    escape_like,
    money,
    normalize_optional_email,
    normalize_optional_phone,
)
from nbos.services.audit_service import record_audit_event
from nbos.services.erp_service import find_or_create_customer_internal
from nbos.services.notification_service import create_notification_if_absent
from nbos.services.project_service import (
    create_project_internal,
    get_project_detail,
    list_projects,
)
from nbos.services.task_service import (
    _to_task_read,
    accessible_task_clause,
    create_task_internal,
)
from nbos.services.workflow_service import dispatch_workflow_event

_DEFAULT_STAGES: tuple[tuple[str, str, int, bool, bool], ...] = (
    ("prospecting", "Prospecting", 1, False, False),
    ("qualification", "Qualification", 2, False, False),
    ("proposal", "Proposal", 3, False, False),
    ("negotiation", "Negotiation", 4, False, False),
    ("closed_won", "Closed Won", 5, True, False),
    ("closed_lost", "Closed Lost", 6, False, True),
)

_STAGE_PROBABILITY: dict[str, int] = {
    "prospecting": 15,
    "qualification": 30,
    "proposal": 55,
    "negotiation": 80,
    "closed_won": 100,
    "closed_lost": 0,
}


def _default_probability(stage: CRMPipelineStage) -> int:
    if stage.is_won:
        return 100
    if stage.is_lost:
        return 0
    return _STAGE_PROBABILITY.get(stage.code, 25)


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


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
        email=c.email,
        phone=c.phone,
        erp_customer_id=c.erp_customer_id,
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
        job_title=lead.job_title,
        source=lead.source,
        status=lead.status,
        owner_user_id=lead.owner_user_id,
        owner_name=lead.owner.full_name if lead.owner else None,
        notes=lead.notes,
        next_follow_up_at=lead.next_follow_up_at,
        last_activity_at=lead.last_activity_at,
        is_archived=lead.is_archived,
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
        erp_customer_id=d.erp_customer_id,
        product_id=d.product_id,
        product_sku=d.product.sku if d.product else None,
        product_name=d.product.name if d.product else None,
        warehouse_id=d.warehouse_id,
        warehouse_name=d.warehouse.name if d.warehouse else None,
        product_quantity=d.product_quantity,
        auto_reserve_on_win=bool(d.auto_reserve_on_win),
        owner_user_id=d.owner_user_id,
        owner_name=d.owner.full_name if d.owner else None,
        value_amount=d.value_amount,
        currency=d.currency,
        probability=d.probability,
        expected_close_date=d.expected_close_date,
        status=d.status,
        lost_reason=d.lost_reason,
        closed_at=d.closed_at,
        notes=d.notes,
        created_at=d.created_at,
        updated_at=d.updated_at,
    )


def _to_interaction_read(i: CRMInteraction) -> CRMInteractionRead:
    return CRMInteractionRead(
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
        [_to_interaction_read(i) for i in interactions],
        [_to_task_read(t) for t in tasks],
    )


async def _load_deal_row(session: AsyncSession, deal_id: uuid.UUID) -> CRMDeal:
    return (
        await session.execute(
            select(CRMDeal)
            .where(CRMDeal.id == deal_id)
            .options(
                selectinload(CRMDeal.stage),
                selectinload(CRMDeal.company),
                selectinload(CRMDeal.contact),
                selectinload(CRMDeal.product),
                selectinload(CRMDeal.warehouse),
                selectinload(CRMDeal.owner),
            )
        )
    ).scalar_one()


# ---- Companies & Contacts ----


async def list_companies(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    owner_user_id: uuid.UUID | None = None,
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
    filters = []
    if owner_user_id is not None:
        filters.append(CRMCompany.owner_user_id == owner_user_id)
    if search and search.strip():
        pat = f"%{escape_like(search.strip())}%"
        filters.append(
            or_(
                CRMCompany.name.ilike(pat, escape="\\"),
                CRMCompany.industry.ilike(pat, escape="\\"),
                CRMCompany.email.ilike(pat, escape="\\"),
            )
        )
    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)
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
    clean_email = normalize_optional_email(payload.email)
    clean_phone = normalize_optional_phone(payload.phone)

    if payload.erp_customer_id is not None:
        cust = await TenantScopedRepository(session, ERPCustomer).get_by_id(
            tenant, payload.erp_customer_id
        )
        if cust is None:
            raise ValidationError("Customer does not belong to this organization.")

    dup = (
        await session.execute(
            select(CRMCompany).where(
                CRMCompany.organization_id == tenant.organization_id,
                func.lower(CRMCompany.name) == payload.name.strip().lower(),
            )
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError(f"Company '{payload.name.strip()}' already exists in this workspace.")

    company = CRMCompany(
        organization_id=tenant.organization_id,
        name=payload.name.strip(),
        industry=payload.industry.strip(),
        website=payload.website.strip(),
        email=clean_email,
        phone=clean_phone,
        erp_customer_id=payload.erp_customer_id,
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


async def get_company_detail(
    session: AsyncSession, *, tenant: TenantContext, company_id: uuid.UUID
) -> CRMCompanyDetailRead:
    company = (
        await session.execute(
            select(CRMCompany)
            .where(
                CRMCompany.id == company_id,
                CRMCompany.organization_id == tenant.organization_id,
            )
            .options(selectinload(CRMCompany.owner))
        )
    ).scalar_one_or_none()
    if company is None:
        raise NotFoundError("Company was not found.")

    contacts = (
        await session.execute(
            select(CRMContact)
            .where(
                CRMContact.organization_id == tenant.organization_id,
                CRMContact.company_id == company_id,
            )
            .options(selectinload(CRMContact.company), selectinload(CRMContact.owner))
            .order_by(CRMContact.created_at.desc())
        )
    ).scalars().all()
    deals = (
        await session.execute(
            select(CRMDeal)
            .where(
                CRMDeal.organization_id == tenant.organization_id,
                CRMDeal.company_id == company_id,
            )
            .options(
                selectinload(CRMDeal.stage),
                selectinload(CRMDeal.company),
                selectinload(CRMDeal.contact),
                selectinload(CRMDeal.product),
                selectinload(CRMDeal.warehouse),
                selectinload(CRMDeal.owner),
            )
            .order_by(CRMDeal.created_at.desc())
        )
    ).scalars().all()
    interactions, tasks = await _load_entity_interactions_and_tasks(
        session,
        organization_id=tenant.organization_id,
        entity_type="company",
        entity_id=company.id,
    )
    return CRMCompanyDetailRead(
        **_to_company_read(company).model_dump(),
        contacts=[_to_contact_read(c) for c in contacts],
        deals=[_to_deal_read(d) for d in deals],
        interactions=interactions,
        tasks=tasks,
    )


async def update_company(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    company_id: uuid.UUID,
    payload: CRMCompanyUpdate,
    ip_address: str,
) -> CRMCompanyRead:
    company = await TenantScopedRepository(session, CRMCompany).get_by_id(
        tenant, company_id
    )
    if company is None:
        raise NotFoundError("Company was not found.")

    if "owner_user_id" in payload.model_fields_set:
        if payload.owner_user_id is None:
            company.owner_user_id = None
        else:
            await _validate_owner(
                session,
                organization_id=tenant.organization_id,
                user_id=payload.owner_user_id,
            )
            company.owner_user_id = payload.owner_user_id
    if payload.name is not None:
        new_name = payload.name.strip()
        if new_name.lower() != company.name.lower():
            dup = (
                await session.execute(
                    select(CRMCompany).where(
                        CRMCompany.organization_id == tenant.organization_id,
                        func.lower(CRMCompany.name) == new_name.lower(),
                        CRMCompany.id != company.id,
                    )
                )
            ).scalar_one_or_none()
            if dup is not None:
                raise ConflictError(f"Company '{new_name}' already exists.")
        company.name = new_name
    for field in ("industry", "website", "notes"):
        val = getattr(payload, field)
        if val is not None:
            setattr(company, field, val.strip())
    if payload.email is not None:
        company.email = normalize_optional_email(payload.email)
    if payload.phone is not None:
        company.phone = normalize_optional_phone(payload.phone)
    if "erp_customer_id" in payload.model_fields_set:
        if payload.erp_customer_id is None:
            company.erp_customer_id = None
        else:
            cust = await TenantScopedRepository(session, ERPCustomer).get_by_id(
                tenant, payload.erp_customer_id
            )
            if cust is None:
                raise ValidationError("Customer does not belong to this organization.")
            company.erp_customer_id = payload.erp_customer_id

    await record_audit_event(
        session,
        action="crm.company.update",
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


async def delete_company(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    company_id: uuid.UUID,
    ip_address: str,
) -> None:
    company = await TenantScopedRepository(session, CRMCompany).get_by_id(
        tenant, company_id
    )
    if company is None:
        raise NotFoundError("Company was not found.")
    await record_audit_event(
        session,
        action="crm.company.delete",
        entity_type="crm_company",
        entity_id=str(company.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"name": company.name},
    )
    await session.delete(company)
    await session.commit()


async def list_contacts(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    company_id: uuid.UUID | None = None,
    owner_user_id: uuid.UUID | None = None,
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
    filters = []
    if company_id is not None:
        filters.append(CRMContact.company_id == company_id)
    if owner_user_id is not None:
        filters.append(CRMContact.owner_user_id == owner_user_id)
    if search and search.strip():
        pat = f"%{escape_like(search.strip())}%"
        filters.append(
            or_(
                CRMContact.first_name.ilike(pat, escape="\\"),
                CRMContact.last_name.ilike(pat, escape="\\"),
                CRMContact.email.ilike(pat, escape="\\"),
                func.concat(CRMContact.first_name, " ", CRMContact.last_name).ilike(
                    pat, escape="\\"
                ),
            )
        )
    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)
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
    clean_email = normalize_optional_email(payload.email)
    clean_phone = normalize_optional_phone(payload.phone)

    if clean_email:
        dup = (
            await session.execute(
                select(CRMContact).where(
                    CRMContact.organization_id == tenant.organization_id,
                    func.lower(CRMContact.email) == clean_email,
                )
            )
        ).scalar_one_or_none()
        if dup is not None:
            raise ConflictError(
                f"A contact with email '{clean_email}' already exists in this workspace."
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
        email=clean_email,
        phone=clean_phone,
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


async def get_contact_detail(
    session: AsyncSession, *, tenant: TenantContext, contact_id: uuid.UUID
) -> CRMContactDetailRead:
    contact = (
        await session.execute(
            select(CRMContact)
            .where(
                CRMContact.id == contact_id,
                CRMContact.organization_id == tenant.organization_id,
            )
            .options(selectinload(CRMContact.company), selectinload(CRMContact.owner))
        )
    ).scalar_one_or_none()
    if contact is None:
        raise NotFoundError("Contact was not found.")

    deals = (
        await session.execute(
            select(CRMDeal)
            .where(
                CRMDeal.organization_id == tenant.organization_id,
                CRMDeal.contact_id == contact_id,
            )
            .options(
                selectinload(CRMDeal.stage),
                selectinload(CRMDeal.company),
                selectinload(CRMDeal.contact),
                selectinload(CRMDeal.product),
                selectinload(CRMDeal.warehouse),
                selectinload(CRMDeal.owner),
            )
            .order_by(CRMDeal.created_at.desc())
        )
    ).scalars().all()
    interactions, tasks = await _load_entity_interactions_and_tasks(
        session,
        organization_id=tenant.organization_id,
        entity_type="contact",
        entity_id=contact.id,
    )
    return CRMContactDetailRead(
        **_to_contact_read(contact).model_dump(),
        deals=[_to_deal_read(d) for d in deals],
        interactions=interactions,
        tasks=tasks,
    )


async def update_contact(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    contact_id: uuid.UUID,
    payload: CRMContactUpdate,
    ip_address: str,
) -> CRMContactRead:
    contact = await TenantScopedRepository(session, CRMContact).get_by_id(
        tenant, contact_id
    )
    if contact is None:
        raise NotFoundError("Contact was not found.")

    if "owner_user_id" in payload.model_fields_set:
        if payload.owner_user_id is None:
            contact.owner_user_id = None
        else:
            await _validate_owner(
                session,
                organization_id=tenant.organization_id,
                user_id=payload.owner_user_id,
            )
            contact.owner_user_id = payload.owner_user_id
    if payload.email is not None:
        clean_email = normalize_optional_email(payload.email)
        if clean_email and clean_email != contact.email:
            dup = (
                await session.execute(
                    select(CRMContact).where(
                        CRMContact.organization_id == tenant.organization_id,
                        func.lower(CRMContact.email) == clean_email,
                        CRMContact.id != contact.id,
                    )
                )
            ).scalar_one_or_none()
            if dup is not None:
                raise ConflictError(f"A contact with email '{clean_email}' already exists.")
        contact.email = clean_email
    if payload.phone is not None:
        contact.phone = normalize_optional_phone(payload.phone)
    if "company_id" in payload.model_fields_set:
        if payload.company_id is None:
            contact.company_id = None
        else:
            comp = await TenantScopedRepository(session, CRMCompany).get_by_id(
                tenant, payload.company_id
            )
            if comp is None:
                raise ValidationError("Company does not belong to this organization.")
            contact.company_id = payload.company_id
    if "erp_customer_id" in payload.model_fields_set:
        if payload.erp_customer_id is None:
            contact.erp_customer_id = None
        else:
            cust = await TenantScopedRepository(session, ERPCustomer).get_by_id(
                tenant, payload.erp_customer_id
            )
            if cust is None:
                raise ValidationError("Customer does not belong to this organization.")
            contact.erp_customer_id = payload.erp_customer_id

    for field in ("first_name", "last_name", "job_title", "notes"):
        val = getattr(payload, field)
        if val is not None:
            setattr(contact, field, val.strip())

    await record_audit_event(
        session,
        action="crm.contact.update",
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


async def delete_contact(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    contact_id: uuid.UUID,
    ip_address: str,
) -> None:
    contact = await TenantScopedRepository(session, CRMContact).get_by_id(
        tenant, contact_id
    )
    if contact is None:
        raise NotFoundError("Contact was not found.")
    await record_audit_event(
        session,
        action="crm.contact.delete",
        entity_type="crm_contact",
        entity_id=str(contact.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
    )
    await session.delete(contact)
    await session.commit()


# ---- Leads & Transactional Conversion ----


async def list_leads(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    status: str | None = None,
    source: str | None = None,
    owner_user_id: uuid.UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    include_archived: bool = False,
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
    filters: list[ColumnElement[bool]] = []
    if not include_archived:
        filters.append(CRMLead.is_archived.is_(False))
    if status:
        filters.append(CRMLead.status == status)
    if source:
        filters.append(CRMLead.source == source)
    if owner_user_id is not None:
        filters.append(CRMLead.owner_user_id == owner_user_id)
    if date_from is not None:
        filters.append(CRMLead.created_at >= datetime.combine(date_from, time.min, tzinfo=UTC))
    if date_to is not None:
        filters.append(CRMLead.created_at <= datetime.combine(date_to, time.max, tzinfo=UTC))
    if search and search.strip():
        pat = f"%{escape_like(search.strip())}%"
        filters.append(
            or_(
                CRMLead.full_name.ilike(pat, escape="\\"),
                CRMLead.email.ilike(pat, escape="\\"),
                CRMLead.company_name.ilike(pat, escape="\\"),
                CRMLead.job_title.ilike(pat, escape="\\"),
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
    clean_email = normalize_optional_email(payload.email)
    clean_phone = normalize_optional_phone(payload.phone)

    lead = CRMLead(
        organization_id=tenant.organization_id,
        full_name=payload.full_name.strip(),
        email=clean_email,
        phone=clean_phone,
        company_name=payload.company_name.strip(),
        job_title=payload.job_title.strip(),
        source=payload.source,
        status=payload.status,
        owner_user_id=owner_id,
        next_follow_up_at=payload.next_follow_up_at,
        notes=payload.notes.strip(),
    )
    session.add(lead)
    await session.flush()

    if owner_id != tenant.user_id:
        await create_notification_if_absent(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=owner_id,
            category="crm",
            title=f"Lead assigned: {lead.full_name}",
            body=lead.company_name or lead.source,
            action_url=f"/app/crm/leads/{lead.id}",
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
    await dispatch_workflow_event(
        session,
        organization_id=tenant.organization_id,
        event_type="lead.created",
        event_id=f"lead.created:{lead.id}",
        payload={
            "lead_id": str(lead.id),
            "full_name": lead.full_name,
            "company_name": lead.company_name,
            "source": lead.source,
            "status": lead.status,
            "owner_user_id": str(lead.owner_user_id) if lead.owner_user_id else None,
        },
        tenant=tenant,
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

    previous_owner = lead.owner_user_id
    if "owner_user_id" in payload.model_fields_set:
        if payload.owner_user_id is None:
            lead.owner_user_id = None
        else:
            await _validate_owner(
                session,
                organization_id=tenant.organization_id,
                user_id=payload.owner_user_id,
            )
            lead.owner_user_id = payload.owner_user_id
            if payload.owner_user_id != previous_owner and payload.owner_user_id != tenant.user_id:
                await create_notification_if_absent(
                    session,
                    organization_id=tenant.organization_id,
                    recipient_user_id=payload.owner_user_id,
                    category="crm",
                    title=f"Lead assigned: {lead.full_name}",
                    body=lead.company_name or lead.source,
                    action_url=f"/app/crm/leads/{lead.id}",
                    required_permission="crm.read",
                )

    for field in ("full_name", "company_name", "job_title", "source", "notes"):
        val = getattr(payload, field)
        if val is not None:
            setattr(lead, field, val.strip() if isinstance(val, str) else val)
    if payload.email is not None:
        lead.email = normalize_optional_email(payload.email)
    if payload.phone is not None:
        lead.phone = normalize_optional_phone(payload.phone)
    if "next_follow_up_at" in payload.model_fields_set:
        lead.next_follow_up_at = payload.next_follow_up_at
    if payload.is_archived is not None:
        lead.is_archived = payload.is_archived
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


async def delete_lead(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    lead_id: uuid.UUID,
    ip_address: str,
) -> None:
    lead = await TenantScopedRepository(session, CRMLead).get_by_id(tenant, lead_id)
    if lead is None:
        raise NotFoundError("Lead was not found.")
    if lead.status == "converted":
        raise ConflictError(
            "Converted leads cannot be permanently deleted; archive the lead instead."
        )
    await record_audit_event(
        session,
        action="crm.lead.delete",
        entity_type="crm_lead",
        entity_id=str(lead.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"full_name": lead.full_name},
    )
    await session.delete(lead)
    await session.commit()


async def convert_lead(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    lead_id: uuid.UUID,
    ip_address: str,
    payload: CRMLeadConvertRequest | None = None,
) -> CRMLeadConversionResponse:
    """Idempotently convert a lead into Company + Contact + ERPCustomer (+ optional Deal)."""
    lead = (
        await session.execute(
            select(CRMLead)
            .where(CRMLead.id == lead_id, CRMLead.organization_id == tenant.organization_id)
            .options(selectinload(CRMLead.owner))
            .with_for_update()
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
        ).scalar_one_or_none()
        if existing_contact is None:
            raise ConflictError(
                "Lead conversion references a contact record that no longer exists."
            )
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
            deal=None,
            already_converted=True,
        )

    req = payload or CRMLeadConvertRequest()

    # 1. Resolve or create ERP Customer first cleanly (prevents duplicates)
    erp_customer: ERPCustomer
    if req.existing_customer_id is not None:
        found_cust = await TenantScopedRepository(session, ERPCustomer).get_by_id(
            tenant, req.existing_customer_id
        )
        if found_cust is None:
            raise ValidationError("Selected ERP customer does not belong to this organization.")
        erp_customer = found_cust
    else:
        erp_customer = await find_or_create_customer_internal(
            session,
            organization_id=tenant.organization_id,
            name=lead.full_name,
            email=lead.email,
            phone=lead.phone,
            company_name=lead.company_name,
        )

    # 2. Resolve or create CRM Company linked to ERPCustomer
    company: CRMCompany | None = None
    if req.existing_company_id is not None:
        company = await TenantScopedRepository(session, CRMCompany).get_by_id(
            tenant, req.existing_company_id
        )
        if company is None:
            raise ValidationError("Selected CRM company does not belong to this organization.")
        if company.erp_customer_id is None:
            company.erp_customer_id = erp_customer.id
    elif lead.company_name.strip():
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
                phone=lead.phone,
                erp_customer_id=erp_customer.id,
                owner_user_id=lead.owner_user_id or tenant.user_id,
            )
            session.add(company)
            await session.flush()
        elif company.erp_customer_id is None:
            company.erp_customer_id = erp_customer.id

    # 3. Resolve or create CRM Contact linked to Company + ERPCustomer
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
            job_title=lead.job_title,
            owner_user_id=lead.owner_user_id or tenant.user_id,
            notes=lead.notes,
        )
        session.add(contact)
        await session.flush()
    else:
        if contact.erp_customer_id is None:
            contact.erp_customer_id = erp_customer.id
        if contact.company_id is None and company is not None:
            contact.company_id = company.id
        if not contact.job_title and lead.job_title:
            contact.job_title = lead.job_title

    now_utc = datetime.now(UTC)
    lead.status = "converted"
    lead.converted_at = now_utc
    lead.last_activity_at = now_utc
    lead.converted_contact_id = contact.id
    lead.converted_company_id = company.id if company else None
    lead.converted_erp_customer_id = erp_customer.id

    # 4. Optionally create an associated opportunity in the same transaction
    created_deal_id: uuid.UUID | None = None
    if req.create_deal:
        pipeline = await ensure_default_pipeline(
            session, organization_id=tenant.organization_id
        )
        stage = pipeline.stages[0]
        if req.deal_stage_id is not None:
            chosen = next((s for s in pipeline.stages if s.id == req.deal_stage_id), None)
            if chosen is None:
                raise ValidationError("Deal stage does not belong to this organization.")
            stage = chosen
        deal_title = (
            req.deal_title.strip()
            if req.deal_title and req.deal_title.strip()
            else f"{lead.company_name or lead.full_name} Opportunity"
        )
        deal_status = "won" if stage.is_won else "lost" if stage.is_lost else "open"
        deal = CRMDeal(
            organization_id=tenant.organization_id,
            title=deal_title,
            pipeline_id=pipeline.id,
            stage_id=stage.id,
            company_id=company.id if company else None,
            contact_id=contact.id,
            erp_customer_id=erp_customer.id,
            owner_user_id=lead.owner_user_id or tenant.user_id,
            value_amount=money(req.deal_value),
            probability=_default_probability(stage),
            status=deal_status,
            closed_at=now_utc if deal_status != "open" else None,
            notes=f"Created during conversion of lead {lead.full_name}.",
        )
        session.add(deal)
        await session.flush()
        created_deal_id = deal.id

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
            "deal_id": str(created_deal_id) if created_deal_id else None,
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
    loaded_deal = (
        _to_deal_read(await _load_deal_row(session, created_deal_id))
        if created_deal_id is not None
        else None
    )
    return CRMLeadConversionResponse(
        lead=_to_lead_read(loaded_lead),
        contact=_to_contact_read(loaded_contact),
        company=_to_company_read(loaded_company) if loaded_company else None,
        erp_customer_id=erp_customer.id,
        deal=loaded_deal,
        already_converted=False,
    )


# ---- Deals & Pipeline ----


async def _resolve_deal_customer_link(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    explicit_customer_id: uuid.UUID | None,
    company_id: uuid.UUID | None,
    contact_id: uuid.UUID | None,
) -> uuid.UUID | None:
    if explicit_customer_id is not None:
        cust = await TenantScopedRepository(session, ERPCustomer).get_by_id(
            tenant, explicit_customer_id
        )
        if cust is None:
            raise ValidationError("Customer does not belong to this organization.")
        return cust.id
    if contact_id is not None:
        contact = await TenantScopedRepository(session, CRMContact).get_by_id(
            tenant, contact_id
        )
        if contact is not None and contact.erp_customer_id is not None:
            return contact.erp_customer_id
    if company_id is not None:
        comp = await TenantScopedRepository(session, CRMCompany).get_by_id(
            tenant, company_id
        )
        if comp is not None and comp.erp_customer_id is not None:
            return comp.erp_customer_id
    return None


async def list_deals(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    stage_id: uuid.UUID | None = None,
    status: str | None = None,
    owner_user_id: uuid.UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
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
            selectinload(CRMDeal.product),
            selectinload(CRMDeal.warehouse),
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
    if owner_user_id is not None:
        filters.append(CRMDeal.owner_user_id == owner_user_id)
    if date_from is not None:
        filters.append(CRMDeal.created_at >= datetime.combine(date_from, time.min, tzinfo=UTC))
    if date_to is not None:
        filters.append(CRMDeal.created_at <= datetime.combine(date_to, time.max, tzinfo=UTC))
    if search and search.strip():
        pat = f"%{escape_like(search.strip())}%"
        filters.append(CRMDeal.title.ilike(pat, escape="\\"))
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
    if payload.pipeline_id is not None:
        pipeline = (
            await session.execute(
                select(CRMPipeline)
                .where(
                    CRMPipeline.id == payload.pipeline_id,
                    CRMPipeline.organization_id == tenant.organization_id,
                )
                .options(selectinload(CRMPipeline.stages))
            )
        ).scalar_one_or_none()
        if pipeline is None:
            raise ValidationError("Pipeline does not belong to this organization.")
    else:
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
        if stage is None or (
            payload.pipeline_id is not None and stage.pipeline_id != pipeline.id
        ):
            raise ValidationError(
                "Pipeline stage does not belong to this organization or pipeline."
            )
    else:
        if not pipeline.stages:
            raise ValidationError("Selected CRM pipeline has no stages.")
        stage = sorted(pipeline.stages, key=lambda s: s.sort_order)[0]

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

    erp_customer_id = await _resolve_deal_customer_link(
        session,
        tenant=tenant,
        explicit_customer_id=payload.erp_customer_id,
        company_id=payload.company_id,
        contact_id=payload.contact_id,
    )
    await _validate_deal_inventory_fields(
        session,
        tenant=tenant,
        product_id=payload.product_id,
        warehouse_id=payload.warehouse_id,
        product_quantity=payload.product_quantity,
        auto_reserve_on_win=payload.auto_reserve_on_win,
    )

    deal_status = "won" if stage.is_won else "lost" if stage.is_lost else "open"
    prob = (
        payload.probability
        if payload.probability is not None
        else _default_probability(stage)
    )
    deal = CRMDeal(
        organization_id=tenant.organization_id,
        title=payload.title.strip(),
        pipeline_id=stage.pipeline_id,
        stage_id=stage.id,
        company_id=payload.company_id,
        contact_id=payload.contact_id,
        erp_customer_id=erp_customer_id,
        product_id=payload.product_id,
        warehouse_id=payload.warehouse_id,
        product_quantity=payload.product_quantity,
        auto_reserve_on_win=payload.auto_reserve_on_win,
        owner_user_id=owner_id,
        value_amount=money(payload.value_amount),
        currency=payload.currency.upper(),
        probability=prob,
        expected_close_date=payload.expected_close_date,
        status=deal_status,
        closed_at=datetime.now(UTC) if deal_status != "open" else None,
        notes=payload.notes.strip(),
    )
    session.add(deal)
    await session.flush()

    if owner_id != tenant.user_id:
        await create_notification_if_absent(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=owner_id,
            category="crm",
            title=f"Deal assigned: {deal.title}",
            body=f"{deal.currency} {deal.value_amount} · {stage.name}",
            action_url=f"/app/crm/deals/{deal.id}",
            required_permission="crm.read",
        )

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
    if deal_status == "won":
        if deal.auto_reserve_on_win:
            await _maybe_reserve_deal_stock_in_tx(
                session, tenant=tenant, deal=deal, ip_address=ip_address
            )
        await dispatch_workflow_event(
            session,
            organization_id=tenant.organization_id,
            tenant=tenant,
            event_type="deal.won",
            event_id=f"deal.won:{deal.id}:{stage.id}",
            payload={
                "deal_id": str(deal.id),
                "title": deal.title,
                "amount": str(deal.value_amount),
                "currency": deal.currency,
                "stage": stage.name,
            },
        )
    await session.commit()
    return _to_deal_read(await _load_deal_row(session, deal.id))


async def _validate_deal_inventory_fields(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    product_id: uuid.UUID | None,
    warehouse_id: uuid.UUID | None,
    product_quantity: Decimal | None,
    auto_reserve_on_win: bool,
) -> None:
    if product_id is not None:
        prod = await TenantScopedRepository(session, ERPProduct).get_by_id(tenant, product_id)
        if prod is None:
            raise ValidationError("Product does not belong to this organization.")
        if auto_reserve_on_win and not prod.track_inventory:
            raise ValidationError(
                "Selected product does not track inventory; enable inventory tracking first."
            )
    if warehouse_id is not None:
        if "warehouse" not in tenant.enabled_modules:
            raise ValidationError("Warehouse module must be enabled to link a warehouse.")
        wh = await TenantScopedRepository(session, Warehouse).get_by_id(tenant, warehouse_id)
        if wh is None:
            raise ValidationError("Warehouse does not belong to this organization.")
    if auto_reserve_on_win:
        if product_id is None or warehouse_id is None or not product_quantity:
            raise ValidationError(
                "auto_reserve_on_win requires product_id, warehouse_id, "
                "and positive product_quantity."
            )
        if product_quantity <= Decimal("0"):
            raise ValidationError("product_quantity must be greater than zero.")
        if "inventory" not in tenant.enabled_modules or "warehouse" not in tenant.enabled_modules:
            raise ValidationError(
                "Inventory and Warehouse modules must be enabled for automatic stock reservation."
            )
        if "inventory.write" not in tenant.permissions:
            raise AuthorizationError(
                "Enabling auto_reserve_on_win requires the inventory.write permission."
            )


async def _load_deal_reservation(
    session: AsyncSession, *, org_id: uuid.UUID, deal_id: uuid.UUID
) -> InventoryReservation | None:
    return (
        await session.execute(
            select(InventoryReservation)
            .where(
                InventoryReservation.organization_id == org_id,
                InventoryReservation.reference_type == "crm_deal",
                InventoryReservation.reference_id == str(deal_id),
            )
            .options(
                selectinload(InventoryReservation.product),
                selectinload(InventoryReservation.warehouse),
            )
            .order_by(InventoryReservation.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()


async def _maybe_reserve_deal_stock_in_tx(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    deal: CRMDeal,
    ip_address: str,
) -> InventoryReservation | None:
    if (
        deal.product_id is None
        or deal.warehouse_id is None
        or deal.product_quantity is None
        or deal.product_quantity <= Decimal("0")
    ):
        return None
    if "inventory" not in tenant.enabled_modules or "warehouse" not in tenant.enabled_modules:
        return None
    if "inventory.write" not in tenant.permissions:
        raise AuthorizationError(
            "Reserving stock from a CRM deal requires the inventory.write permission."
        )
    existing = await _load_deal_reservation(
        session, org_id=tenant.organization_id, deal_id=deal.id
    )
    if existing is not None and existing.status in {"active", "fulfilled"}:
        return existing

    cycle = int(
        (
            await session.execute(
                select(func.count(InventoryReservation.id)).where(
                    InventoryReservation.organization_id == tenant.organization_id,
                    InventoryReservation.reference_type == "crm_deal",
                    InventoryReservation.reference_id == str(deal.id),
                )
            )
        ).scalar_one()
    )
    from nbos.schemas.inventory import InventoryReservationCreate
    from nbos.services.inventory_service import create_reservation

    res_read = await create_reservation(
        session,
        tenant=tenant,
        payload=InventoryReservationCreate(
            product_id=deal.product_id,
            warehouse_id=deal.warehouse_id,
            quantity=deal.product_quantity,
            reference_type="crm_deal",
            reference_id=str(deal.id),
            notes=f"Auto-reserved for won CRM deal: {deal.title}",
        ),
        ip_address=ip_address,
        source_module="crm",
        idempotency_key=f"crm-deal-res:{deal.id.hex}:{cycle + 1}",
        commit=False,
    )
    session.add(
        CRMInteraction(
            organization_id=tenant.organization_id,
            entity_type="deal",
            entity_id=deal.id,
            interaction_type="note",
            subject=f"Stock reserved: {res_read.quantity} x {res_read.product_sku}",
            body=f"Warehouse: {res_read.warehouse_name} (status: {res_read.status})",
            actor_user_id=tenant.user_id,
        )
    )
    return await _load_deal_reservation(
        session, org_id=tenant.organization_id, deal_id=deal.id
    )


async def _maybe_release_deal_stock_in_tx(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    deal: CRMDeal,
    ip_address: str,
    reason: str,
) -> None:
    if "inventory" not in tenant.enabled_modules:
        return
    existing = await _load_deal_reservation(
        session, org_id=tenant.organization_id, deal_id=deal.id
    )
    if existing is None or existing.status != "active":
        return
    if "inventory.write" not in tenant.permissions:
        raise AuthorizationError(
            "Releasing reserved stock for this CRM deal requires inventory.write."
        )
    from nbos.services.inventory_service import release_reservation

    rel = await release_reservation(
        session,
        tenant=tenant,
        reservation_id=existing.id,
        fulfill=False,
        ip_address=ip_address,
        source_module="crm",
        commit=False,
    )
    session.add(
        CRMInteraction(
            organization_id=tenant.organization_id,
            entity_type="deal",
            entity_id=deal.id,
            interaction_type="note",
            subject=f"Stock reservation released: {rel.quantity} x {rel.product_sku}",
            body=reason,
            actor_user_id=tenant.user_id,
        )
    )


async def reserve_deal_stock(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    deal_id: uuid.UUID,
    ip_address: str,
) -> CRMDealLinkedReservationRead:
    deal = (
        await session.execute(
            select(CRMDeal)
            .where(CRMDeal.id == deal_id, CRMDeal.organization_id == tenant.organization_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if deal is None:
        raise NotFoundError("Deal was not found.")
    if (
        deal.product_id is None
        or deal.warehouse_id is None
        or deal.product_quantity is None
        or deal.product_quantity <= Decimal("0")
    ):
        raise ValidationError(
            "Link a product, warehouse, and positive quantity on the deal before reserving stock."
        )
    if deal.status == "lost":
        raise ConflictError("Cannot reserve stock for a lost deal.")
    res = await _maybe_reserve_deal_stock_in_tx(
        session, tenant=tenant, deal=deal, ip_address=ip_address
    )
    if res is None:
        raise ConflictError("Stock reservation could not be created.")
    await session.commit()
    return CRMDealLinkedReservationRead(
        id=res.id,
        product_id=res.product_id,
        product_sku=res.product.sku,
        product_name=res.product.name,
        warehouse_id=res.warehouse_id,
        warehouse_name=res.warehouse.name,
        quantity=res.quantity,
        status=res.status,
        created_at=res.created_at,
    )


async def release_deal_stock(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    deal_id: uuid.UUID,
    ip_address: str,
) -> CRMDealLinkedReservationRead:
    deal = (
        await session.execute(
            select(CRMDeal)
            .where(CRMDeal.id == deal_id, CRMDeal.organization_id == tenant.organization_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if deal is None:
        raise NotFoundError("Deal was not found.")
    existing = await _load_deal_reservation(
        session, org_id=tenant.organization_id, deal_id=deal.id
    )
    if existing is None or existing.status != "active":
        raise ConflictError("No active stock reservation is linked to this deal.")
    await _maybe_release_deal_stock_in_tx(
        session,
        tenant=tenant,
        deal=deal,
        ip_address=ip_address,
        reason="Manually released from CRM deal view.",
    )
    await session.commit()
    reloaded = await _load_deal_reservation(
        session, org_id=tenant.organization_id, deal_id=deal.id
    )
    if reloaded is None:
        raise NotFoundError("Reservation was not found.")
    return CRMDealLinkedReservationRead(
        id=reloaded.id,
        product_id=reloaded.product_id,
        product_sku=reloaded.product.sku,
        product_name=reloaded.product.name,
        warehouse_id=reloaded.warehouse_id,
        warehouse_name=reloaded.warehouse.name,
        quantity=reloaded.quantity,
        status=reloaded.status,
        created_at=reloaded.created_at,
    )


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
                selectinload(CRMDeal.product),
                selectinload(CRMDeal.warehouse),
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
    linked_project: CRMDealLinkedProjectRead | None = None
    if "projects" in tenant.enabled_modules and "projects.read" in tenant.permissions:
        proj_rows, _ = await list_projects(
            session,
            tenant=tenant,
            source_deal_id=deal.id,
            limit=1,
            offset=0,
        )
        if proj_rows:
            p0 = proj_rows[0]
            linked_project = CRMDealLinkedProjectRead(
                id=p0.id,
                code=p0.code,
                name=p0.name,
                status=p0.status,
                progress_percent=p0.progress_percent,
            )
    linked_reservation: CRMDealLinkedReservationRead | None = None
    if "inventory" in tenant.enabled_modules and "inventory.read" in tenant.permissions:
        res_row = await _load_deal_reservation(
            session, org_id=tenant.organization_id, deal_id=deal.id
        )
        if res_row is not None:
            linked_reservation = CRMDealLinkedReservationRead(
                id=res_row.id,
                product_id=res_row.product_id,
                product_sku=res_row.product.sku,
                product_name=res_row.product.name,
                warehouse_id=res_row.warehouse_id,
                warehouse_name=res_row.warehouse.name,
                quantity=res_row.quantity,
                status=res_row.status,
                created_at=res_row.created_at,
            )
    return CRMDealDetailRead(
        **_to_deal_read(deal).model_dump(),
        interactions=interactions,
        tasks=tasks,
        linked_project=linked_project,
        linked_reservation=linked_reservation,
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
            .with_for_update()
        )
    ).scalar_one_or_none()
    if deal is None:
        raise NotFoundError("Deal was not found.")

    if payload.title is not None:
        deal.title = payload.title.strip()
    if payload.notes is not None:
        deal.notes = payload.notes.strip()
    if payload.lost_reason is not None:
        deal.lost_reason = payload.lost_reason.strip()
    if payload.value_amount is not None:
        deal.value_amount = money(payload.value_amount)
    if "expected_close_date" in payload.model_fields_set:
        deal.expected_close_date = payload.expected_close_date
    if payload.probability is not None:
        deal.probability = payload.probability

    if "company_id" in payload.model_fields_set:
        if payload.company_id is None:
            deal.company_id = None
        else:
            comp = await TenantScopedRepository(session, CRMCompany).get_by_id(
                tenant, payload.company_id
            )
            if comp is None:
                raise ValidationError("Company does not belong to this organization.")
            deal.company_id = payload.company_id
            if deal.erp_customer_id is None and comp.erp_customer_id is not None:
                deal.erp_customer_id = comp.erp_customer_id

    if "contact_id" in payload.model_fields_set:
        if payload.contact_id is None:
            deal.contact_id = None
        else:
            cont = await TenantScopedRepository(session, CRMContact).get_by_id(
                tenant, payload.contact_id
            )
            if cont is None:
                raise ValidationError("Contact does not belong to this organization.")
            deal.contact_id = payload.contact_id
            if deal.erp_customer_id is None and cont.erp_customer_id is not None:
                deal.erp_customer_id = cont.erp_customer_id

    if "erp_customer_id" in payload.model_fields_set:
        if payload.erp_customer_id is None:
            deal.erp_customer_id = None
        else:
            cust = await TenantScopedRepository(session, ERPCustomer).get_by_id(
                tenant, payload.erp_customer_id
            )
            if cust is None:
                raise ValidationError("Customer does not belong to this organization.")
            deal.erp_customer_id = payload.erp_customer_id

    fields = payload.model_fields_set
    if any(
        k in fields
        for k in ("product_id", "warehouse_id", "product_quantity", "auto_reserve_on_win")
    ):
        new_pid = payload.product_id if "product_id" in fields else deal.product_id
        new_wid = payload.warehouse_id if "warehouse_id" in fields else deal.warehouse_id
        new_qty = (
            payload.product_quantity if "product_quantity" in fields else deal.product_quantity
        )
        new_auto = (
            bool(payload.auto_reserve_on_win)
            if "auto_reserve_on_win" in fields and payload.auto_reserve_on_win is not None
            else bool(deal.auto_reserve_on_win)
        )
        await _validate_deal_inventory_fields(
            session,
            tenant=tenant,
            product_id=new_pid,
            warehouse_id=new_wid,
            product_quantity=new_qty,
            auto_reserve_on_win=new_auto,
        )
        changing_allocation = (
            new_pid != deal.product_id
            or new_wid != deal.warehouse_id
            or new_qty != deal.product_quantity
        )
        if changing_allocation and "inventory" in tenant.enabled_modules:
            active_res = await _load_deal_reservation(
                session, org_id=tenant.organization_id, deal_id=deal.id
            )
            if active_res is not None and active_res.status == "active":
                raise ConflictError(
                    "Release the active stock reservation before changing linked product, "
                    "warehouse, or quantity."
                )
        deal.product_id = new_pid
        deal.warehouse_id = new_wid
        deal.product_quantity = new_qty
        deal.auto_reserve_on_win = new_auto

    previous_owner = deal.owner_user_id
    if "owner_user_id" in payload.model_fields_set:
        if payload.owner_user_id is None:
            deal.owner_user_id = None
        else:
            await _validate_owner(
                session,
                organization_id=tenant.organization_id,
                user_id=payload.owner_user_id,
            )
            deal.owner_user_id = payload.owner_user_id
            if payload.owner_user_id != previous_owner and payload.owner_user_id != tenant.user_id:
                await create_notification_if_absent(
                    session,
                    organization_id=tenant.organization_id,
                    recipient_user_id=payload.owner_user_id,
                    category="crm",
                    title=f"Deal assigned: {deal.title}",
                    body=f"{deal.currency} {deal.value_amount}",
                    action_url=f"/app/crm/deals/{deal.id}",
                    required_permission="crm.read",
                )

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
        if deal.status == "won" and not new_stage.is_won:
            linked_proj_id = (
                await session.execute(
                    select(Project.id).where(
                        Project.organization_id == tenant.organization_id,
                        Project.source_deal_id == deal.id,
                    )
                )
            ).scalar_one_or_none()
            if linked_proj_id is not None:
                raise ConflictError(
                    "Won deals with a linked delivery project cannot move out of a won stage."
                )
        old_stage_name = deal.stage.name
        old_status = deal.status
        deal.stage_id = new_stage.id
        deal.pipeline_id = new_stage.pipeline_id
        if new_stage.is_won:
            deal.status = "won"
            deal.closed_at = datetime.now(UTC)
            if payload.probability is None:
                deal.probability = 100
            # When won, ensure ERP customer link exists when company/contact can be promoted cleanly
            if deal.erp_customer_id is None:
                deal.erp_customer_id = await _resolve_deal_customer_link(
                    session,
                    tenant=tenant,
                    explicit_customer_id=None,
                    company_id=deal.company_id,
                    contact_id=deal.contact_id,
                )
            if deal.auto_reserve_on_win:
                await _maybe_reserve_deal_stock_in_tx(
                    session, tenant=tenant, deal=deal, ip_address=ip_address
                )
        elif new_stage.is_lost:
            deal.status = "lost"
            deal.closed_at = datetime.now(UTC)
            if payload.probability is None:
                deal.probability = 0
            await _maybe_release_deal_stock_in_tx(
                session,
                tenant=tenant,
                deal=deal,
                ip_address=ip_address,
                reason=f"Auto-released when deal moved to lost stage '{new_stage.name}'.",
            )
        else:
            deal.status = "open"
            deal.closed_at = None
            if payload.probability is None:
                deal.probability = _default_probability(new_stage)
            if old_status == "won":
                await _maybe_release_deal_stock_in_tx(
                    session,
                    tenant=tenant,
                    deal=deal,
                    ip_address=ip_address,
                    reason=f"Auto-released when won deal moved back to '{new_stage.name}'.",
                )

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
    if deal.status == "won":
        await dispatch_workflow_event(
            session,
            organization_id=tenant.organization_id,
            event_type="deal.won",
            event_id=f"deal.won:{deal.id}",
            payload={
                "deal_id": str(deal.id),
                "title": deal.title,
                "value_amount": str(deal.value_amount),
                "currency": deal.currency,
                "owner_user_id": str(deal.owner_user_id) if deal.owner_user_id else None,
            },
            tenant=tenant,
        )
    await session.commit()
    return _to_deal_read(await _load_deal_row(session, deal.id))


async def delete_deal(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    deal_id: uuid.UUID,
    ip_address: str,
) -> None:
    deal = await TenantScopedRepository(session, CRMDeal).get_by_id(tenant, deal_id)
    if deal is None:
        raise NotFoundError("Deal was not found.")
    await record_audit_event(
        session,
        action="crm.deal.delete",
        entity_type="crm_deal",
        entity_id=str(deal.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"title": deal.title},
    )
    await session.delete(deal)
    await session.commit()


async def create_project_from_deal(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    deal_id: uuid.UUID,
    payload: CRMDealCreateProjectRequest,
    ip_address: str,
) -> tuple[ProjectDetailRead, bool]:
    """Launch a delivery project from a won CRM deal (idempotent per deal)."""
    if "crm.read" not in tenant.permissions:
        raise AuthorizationError("CRM read permission is required to view this deal.")
    if "projects.write" not in tenant.permissions:
        raise AuthorizationError("Project write permission is required to launch a project.")

    deal = (
        await session.execute(
            select(CRMDeal)
            .where(CRMDeal.id == deal_id, CRMDeal.organization_id == tenant.organization_id)
            .options(
                selectinload(CRMDeal.company),
                selectinload(CRMDeal.contact),
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if deal is None:
        raise NotFoundError("Deal was not found.")
    if deal.status != "won":
        raise ValidationError("Only won deals can be launched as delivery projects.")

    existing_id = (
        await session.execute(
            select(Project.id).where(
                Project.organization_id == tenant.organization_id,
                Project.source_deal_id == deal.id,
            )
        )
    ).scalar_one_or_none()
    if existing_id is not None:
        return (
            await get_project_detail(session, tenant=tenant, project_id=existing_id),
            False,
        )

    customer_id = deal.erp_customer_id
    if customer_id is None and deal.company is not None:
        customer_id = deal.company.erp_customer_id
    if customer_id is None and deal.contact is not None:
        customer_id = deal.contact.erp_customer_id
    if customer_id is not None and (
        "erp_core" not in tenant.enabled_modules or "erp_core.read" not in tenant.permissions
    ):
        # Preserve linked canonical customer_id directly at DB level when user creates project
        pass

    owner_id = payload.owner_user_id
    if owner_id is None and deal.owner_user_id is not None:
        active_owner = (
            await session.execute(
                select(Membership.id).where(
                    Membership.organization_id == tenant.organization_id,
                    Membership.user_id == deal.owner_user_id,
                    Membership.status == "active",
                )
            )
        ).scalar_one_or_none()
        owner_id = deal.owner_user_id if active_owner is not None else tenant.user_id
    if owner_id is None:
        owner_id = tenant.user_id

    project_name = payload.name.strip() if payload.name else f"{deal.title} Delivery"
    project_desc = (
        payload.description.strip()
        if payload.description is not None
        else (deal.notes or f"Delivery project launched from CRM deal '{deal.title}'.")
    )

    try:
        async with session.begin_nested():
            project = await create_project_internal(
                session,
                tenant=tenant,
                payload=ProjectCreate(
                    name=project_name,
                    description=project_desc,
                    status=payload.status,
                    priority=payload.priority,
                    owner_user_id=owner_id,
                    customer_id=customer_id,
                    source_deal_id=deal.id,
                    start_date=payload.start_date,
                    target_end_date=payload.target_end_date or deal.expected_close_date,
                ),
                ip_address=ip_address,
            )
    except IntegrityError:
        existing_id = (
            await session.execute(
                select(Project.id).where(
                    Project.organization_id == tenant.organization_id,
                    Project.source_deal_id == deal.id,
                )
            )
        ).scalar_one_or_none()
        if existing_id is not None:
            return (
                await get_project_detail(session, tenant=tenant, project_id=existing_id),
                False,
            )
        raise
    session.add(
        CRMInteraction(
            organization_id=tenant.organization_id,
            entity_type="deal",
            entity_id=deal.id,
            interaction_type="note",
            subject=f"Launched delivery project {project.code}",
            body=f"Created project '{project.name}' ({project.code}) from won deal.",
            actor_user_id=tenant.user_id,
        )
    )
    await session.commit()
    return await get_project_detail(session, tenant=tenant, project_id=project.id), True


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
    commit: bool = True,
) -> CRMInteractionRead:
    await _ensure_crm_entity_exists(
        session, tenant=tenant, entity_type=entity_type, entity_id=entity_id
    )
    now_utc = datetime.now(UTC)
    inter = CRMInteraction(
        organization_id=tenant.organization_id,
        entity_type=entity_type,
        entity_id=entity_id,
        interaction_type=payload.interaction_type,
        subject=payload.subject.strip(),
        body=payload.body.strip(),
        actor_user_id=tenant.user_id,
        occurred_at=now_utc,
    )
    session.add(inter)
    if entity_type == "lead":
        lead = await TenantScopedRepository(session, CRMLead).get_by_id(tenant, entity_id)
        if lead is not None:
            lead.last_activity_at = now_utc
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
    if commit:
        await session.commit()
    else:
        await session.flush()

    loaded = (
        await session.execute(
            select(CRMInteraction)
            .where(CRMInteraction.id == inter.id)
            .options(selectinload(CRMInteraction.actor))
        )
    ).scalar_one()
    return _to_interaction_read(loaded)


async def create_crm_followup_task(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    entity_type: str,
    entity_id: uuid.UUID,
    payload: CRMFollowUpTaskCreate,
    ip_address: str,
    commit: bool = True,
) -> TaskRead:
    if "tasks" not in tenant.enabled_modules or "tasks.write" not in tenant.permissions:
        raise AuthorizationError("Permission 'tasks.write' is required to create follow-up tasks.")
    entity_label = await _ensure_crm_entity_exists(
        session, tenant=tenant, entity_type=entity_type, entity_id=entity_id
    )
    assignee_id = payload.assignee_user_id or tenant.user_id
    task = await create_task_internal(
        session,
        tenant=tenant,
        payload=TaskCreate(
            title=payload.title,
            description=payload.description,
            priority=payload.priority,
            due_at=payload.due_at,
            assignee_user_id=assignee_id,
            source_module="crm",
            source_entity_type=entity_type,
            source_entity_id=entity_id,
        ),
        ip_address=ip_address,
    )
    now_utc = datetime.now(UTC)
    if entity_type == "lead":
        lead = await TenantScopedRepository(session, CRMLead).get_by_id(tenant, entity_id)
        if lead is not None:
            lead.last_activity_at = now_utc
            if payload.due_at is not None and (
                lead.next_follow_up_at is None
                or _as_utc(payload.due_at) < _as_utc(lead.next_follow_up_at)  # type: ignore[operator]
            ):
                lead.next_follow_up_at = payload.due_at

    session.add(
        CRMInteraction(
            organization_id=tenant.organization_id,
            entity_type=entity_type,
            entity_id=entity_id,
            interaction_type="follow_up",
            subject=f"Follow-up task scheduled: {task.title}",
            body=f"Linked to {entity_type} '{entity_label}'.",
            actor_user_id=tenant.user_id,
        )
    )
    if assignee_id != tenant.user_id:
        await create_notification_if_absent(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=assignee_id,
            category="crm",
            title=f"Follow-up scheduled: {task.title}",
            body=f"CRM {entity_type}: {entity_label}",
            action_url=f"/app/tasks/{task.id}",
            required_permission="tasks.read",
        )
    if commit:
        await session.commit()
    else:
        await session.flush()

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


async def list_crm_activities(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    limit: int = 30,
) -> CRMActivityFeedRead:
    interactions = (
        await session.execute(
            select(CRMInteraction)
            .where(CRMInteraction.organization_id == tenant.organization_id)
            .options(selectinload(CRMInteraction.actor))
            .order_by(CRMInteraction.occurred_at.desc())
            .limit(limit)
        )
    ).scalars().all()

    now_utc = datetime.now(UTC)
    horizon = now_utc + timedelta(days=7)
    followup_stmt = select(Task).where(
        Task.organization_id == tenant.organization_id,
        Task.source_module == "crm",
        Task.status.notin_(("completed", "cancelled")),
    )
    fu_clause = accessible_task_clause(tenant)
    if fu_clause is not None:
        followup_stmt = followup_stmt.where(fu_clause)
    followup_tasks = (
        await session.execute(
            followup_stmt
            .options(
                selectinload(Task.assignee),
                selectinload(Task.label_links).selectinload(TaskLabelLink.label),
            )
            .order_by(Task.due_at.asc().nulls_last(), Task.created_at.desc())
            .limit(limit)
        )
    ).scalars().all()

    overdue: list[TaskRead] = []
    upcoming: list[TaskRead] = []
    for t in followup_tasks:
        due = _as_utc(t.due_at)
        if due is not None and due < now_utc:
            overdue.append(_to_task_read(t))
        elif due is None or due <= horizon:
            upcoming.append(_to_task_read(t))

    return CRMActivityFeedRead(
        recent_interactions=[_to_interaction_read(i) for i in interactions],
        upcoming_followups=upcoming,
        overdue_followups=overdue,
    )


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
        CRMLead.organization_id == tenant.organization_id,
        CRMLead.is_archived.is_(False),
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

    now_utc = datetime.now(UTC)
    horizon = now_utc + timedelta(days=7)
    followup_due_stmt = select(Task.due_at).where(
        Task.organization_id == tenant.organization_id,
        Task.source_module == "crm",
        Task.status.notin_(("completed", "cancelled")),
    )
    dues_clause = accessible_task_clause(tenant)
    if dues_clause is not None:
        followup_due_stmt = followup_due_stmt.where(dues_clause)
    followup_due_rows = (await session.execute(followup_due_stmt)).scalars().all()

    upcoming_followups = 0
    overdue_followups = 0
    for due_raw in followup_due_rows:
        due = _as_utc(due_raw)
        if due is None:
            continue
        if due < now_utc:
            overdue_followups += 1
        elif due <= horizon:
            upcoming_followups += 1

    stage_stats = [
        CRMStageAnalytics(
            stage_id=s.id,
            stage_name=s.name,
            deal_count=sum(1 for d in deals if d.stage_id == s.id),
            total_value=money(
                sum((d.value_amount for d in deals if d.stage_id == s.id), Decimal("0.00"))
            ),
        )
        for s in pipeline.stages
    ]

    total_leads = len(leads)
    converted_leads = sum(1 for st in leads if st == "converted")
    conv_rate = (
        money(Decimal(converted_leads) * Decimal("100.00") / Decimal(total_leads))
        if total_leads > 0
        else Decimal("0.00")
    )

    await session.commit()
    return CRMAnalyticsSummary(
        total_leads=total_leads,
        new_leads=sum(1 for st in leads if st == "new"),
        qualified_leads=sum(1 for st in leads if st == "qualified"),
        converted_leads=converted_leads,
        conversion_rate_percent=conv_rate,
        open_deals_count=sum(1 for d in deals if d.status == "open"),
        open_pipeline_value=money(
            sum((d.value_amount for d in deals if d.status == "open"), Decimal("0.00"))
        ),
        won_deals_count=sum(1 for d in deals if d.status == "won"),
        lost_deals_count=sum(1 for d in deals if d.status == "lost"),
        won_deals_value=money(
            sum((d.value_amount for d in deals if d.status == "won"), Decimal("0.00"))
        ),
        upcoming_followups_count=upcoming_followups,
        overdue_followups_count=overdue_followups,
        stages=stage_stats,
    )
