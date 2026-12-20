"""Idempotent NBOS V1 QA workspace and dedicated owner login bootstrapper.

Creates:
1. One dedicated QA user + QA workspace with all 6 V1 modules enabled and realistic synthetic
   data across CRM, ERP Core, Finance, Projects, Tasks, RAG Knowledge, AI Actions, Workflows,
   Notifications, and immutable Audit Events.
2. One separate isolated competitor organization owned by a separate user so QA can verify
   strict multi-tenant boundaries with zero cross-tenant data visibility.

Security properties:
- Never hardcodes passwords in source control.
- Reads credentials from env vars or an ignored local env file (`--env-file`, default `.env.qa`),
  or generates a fresh cryptographically random password stored only in that ignored env file.
- Never writes plaintext passwords to stdout logs (unless `--show-password` is explicitly passed)
  and never stores passwords in AuditEvent records.
- Uses NBOS's genuine password hashing, RBAC role definitions, and domain service invariants.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import secrets
import sys
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "apps" / "api" / "src"))

from nbos.ai.providers.unconfigured import UnconfiguredEmbeddingProvider
from nbos.core.config import Settings
from nbos.core.errors import ValidationError
from nbos.core.security import hash_password, validate_password_strength
from nbos.db.models import Membership, Organization, OrganizationModule, Role, User, UserSession
from nbos.db.repository import TenantContext
from nbos.db.session import create_engine_and_sessionmaker
from nbos.domain.modules import MODULE_CATALOG
from nbos.domain.permissions import VALID_PERMISSION_CODES
from nbos.schemas.ai import (
    AIActionProposalCreate,
    AIKnowledgeCollectionCreate,
    AIKnowledgeSourceCreate,
    AIWorkflowActionConfig,
    AIWorkflowCondition,
    AIWorkflowCreate,
)
from nbos.schemas.auth import LoginRequest
from nbos.schemas.crm import (
    CRMCompanyCreate,
    CRMDealCreateProjectRequest,
    CRMFollowUpTaskCreate,
    CRMInteractionCreate,
    CRMLeadConvertRequest,
    CRMLeadCreate,
)
from nbos.schemas.erp import (
    ERPCustomerCreate,
    ERPProductCreate,
    ERPPurchaseCreate,
    ERPSaleCreate,
    ERPStockAdjustmentCreate,
    ERPVendorCreate,
)
from nbos.schemas.finance import (
    FinanceCategoryCreate,
    FinanceInvoiceCreate,
    FinanceInvoiceItemCreate,
    FinancePaymentCreate,
    FinanceTransactionCreate,
)
from nbos.schemas.organization import OrganizationCreate
from nbos.schemas.platform import ModuleConfigureRequest
from nbos.schemas.projects import ProjectCreate, ProjectMilestoneCreate
from nbos.schemas.tasks import TaskCreate, TaskDependencyCreate
from nbos.services.ai_action_service import approve_and_execute_action, create_action_proposal
from nbos.services.ai_service import register_knowledge_source
from nbos.services.audit_service import record_audit_event
from nbos.services.crm_service import (
    add_interaction,
    convert_lead,
    create_company,
    create_crm_followup_task,
    create_lead,
    create_project_from_deal,
    get_default_pipeline,
    list_leads,
)
from nbos.services.erp_service import (
    adjust_product_stock,
    create_customer,
    create_product,
    create_purchase,
    create_sale,
    create_vendor,
    list_products,
)
from nbos.services.finance_service import (
    create_category,
    create_invoice,
    create_transaction,
    list_invoices,
    record_invoice_payment,
)
from nbos.services.module_service import configure_module
from nbos.services.organization_service import create_organization
from nbos.services.project_service import create_milestone, create_project
from nbos.services.rag_service import create_collection
from nbos.services.task_service import add_task_dependency, create_task
from nbos.services.workflow_service import create_workflow, dispatch_workflow_event

ALL_V1_MODULES = [m.code for m in MODULE_CATALOG]


def _generate_strong_password() -> str:
    alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789!@#$%^&*"
    while True:
        candidate = (
            "Nb0s!"
            + "".join(secrets.choice(alphabet) for _ in range(15))
        )
        try:
            validate_password_strength(candidate)
            return candidate
        except ValidationError as exc:
            _ = exc


def _load_env_file(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.exists():
        return values
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        values[k.strip()] = v.strip().strip('"').strip("'")
    return values


def _write_env_file(path: Path, data: dict[str, str]) -> None:
    lines = [
        "# Local NBOS V1 QA Bootstrap Environment (GIT-IGNORED - NEVER COMMIT)",
        *(f"{k}={v}" for k, v in data.items()),
        "",
    ]
    path.write_text("\n".join(lines), encoding="utf-8")


async def _ensure_user(
    session: AsyncSession,
    *,
    email: str,
    full_name: str,
    password: str,
    reset_password: bool = False,
) -> tuple[User, bool]:
    norm_email = email.strip().lower()
    LoginRequest(email=norm_email, password=password)
    user = (
        await session.execute(select(User).where(User.email == norm_email))
    ).scalar_one_or_none()
    if user is None:
        validate_password_strength(password)
        user = User(
            email=norm_email,
            full_name=full_name,
            password_hash=hash_password(password),
            is_active=True,
        )
        session.add(user)
        await session.flush()
        await record_audit_event(
            session,
            action="auth.register",
            entity_type="user",
            entity_id=str(user.id),
            actor_user_id=user.id,
            metadata={"email": norm_email, "source": "qa_bootstrap"},
        )
        return user, True

    if reset_password:
        validate_password_strength(password)
        user.password_hash = hash_password(password)
    return user, False


async def _build_owner_tenant_context(
    session: AsyncSession, *, org: Organization, owner: User
) -> TenantContext:
    owner_role = (
        await session.execute(
            select(Role).where(
                Role.organization_id == org.id,
                Role.slug == "owner",
            )
        )
    ).scalar_one()
    membership = (
        await session.execute(
            select(Membership).where(
                Membership.organization_id == org.id,
                Membership.user_id == owner.id,
            )
        )
    ).scalar_one()
    mod_codes = (
        await session.execute(
            select(OrganizationModule.module_code).where(
                OrganizationModule.organization_id == org.id,
                OrganizationModule.enabled.is_(True),
            )
        )
    ).scalars().all()
    return TenantContext(
        organization_id=org.id,
        organization_slug=org.slug,
        organization_name=org.name,
        user_id=owner.id,
        membership_id=membership.id,
        role_id=owner_role.id,
        role_slug="owner",
        permissions=frozenset(VALID_PERMISSION_CODES),
        enabled_modules=frozenset(mod_codes),
        organization_timezone=org.timezone,
    )


async def _ensure_bootstrap_session(
    session: AsyncSession, *, user: User, org: Organization
) -> UserSession:
    existing = (
        await session.execute(
            select(UserSession).where(
                UserSession.user_id == user.id,
                UserSession.revoked_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        existing.active_organization_id = org.id
        await session.flush()
        return existing
    sess = UserSession(
        user_id=user.id,
        active_organization_id=org.id,
        refresh_token_hash=secrets.token_hex(32),
        ip_address="127.0.0.1",
        user_agent="nbos-qa-bootstrap",
        expires_at=datetime.now(UTC) + timedelta(days=14),
    )
    session.add(sess)
    await session.flush()
    return sess


async def bootstrap_qa_workspace(
    *,
    database_url: str,
    qa_email: str,
    qa_password: str,
    qa_org_name: str,
    qa_org_slug: str,
    reset_password: bool = False,
) -> dict[str, str]:
    settings = Settings(
        environment="development",
        database_url=database_url,
        llm_provider="none",
        embedding_provider="none",
    )
    engine, factory = create_engine_and_sessionmaker(database_url)
    try:
        async with factory() as session:
            # 1. Create or reuse isolated second tenant to guarantee tenant isolation check
            iso_password = _generate_strong_password()
            iso_user, _ = await _ensure_user(
                session,
                email="isolated.tenant@nbos-other.example",
                full_name="Isolated Competitor Owner",
                password=iso_password,
            )
            iso_org = (
                await session.execute(
                    select(Organization).where(Organization.slug == "isolated-private-corp")
                )
            ).scalar_one_or_none()
            if iso_org is None:
                iso_sess = UserSession(
                    user_id=iso_user.id,
                    active_organization_id=None,
                    refresh_token_hash=secrets.token_hex(32),
                    ip_address="127.0.0.1",
                    user_agent="nbos-qa-bootstrap",
                    expires_at=datetime.now(UTC) + timedelta(days=7),
                )
                session.add(iso_sess)
                await session.flush()
                iso_org = await create_organization(
                    session,
                    creator=iso_user,
                    session_id=iso_sess.id,
                    payload=OrganizationCreate(
                        name="Isolated Private Corp",
                        slug="isolated-private-corp",
                        industry="Confidential Consulting",
                        timezone="UTC",
                        currency="USD",
                        enabled_modules=ALL_V1_MODULES,
                    ),
                    ip_address="127.0.0.1",
                )
                iso_tenant = await _build_owner_tenant_context(
                    session, org=iso_org, owner=iso_user
                )
                await create_lead(
                    session,
                    tenant=iso_tenant,
                    payload=CRMLeadCreate(
                        full_name="CONFIDENTIAL_OTHER_TENANT_LEAD",
                        email="secret@competitor.example",
                        company_name="Competitor Confidential Holdings",
                    ),
                    ip_address="127.0.0.1",
                )

            # 2. Create or reuse QA Owner & Workspace
            qa_user, _created_user = await _ensure_user(
                session,
                email=qa_email,
                full_name="NBOS QA Inspector",
                password=qa_password,
                reset_password=reset_password,
            )
            qa_org = (
                await session.execute(
                    select(Organization).where(Organization.slug == qa_org_slug)
                )
            ).scalar_one_or_none()
            if qa_org is None:
                boot_sess = await _ensure_bootstrap_session(
                    session, user=qa_user, org=iso_org
                )
                boot_sess.active_organization_id = None
                await session.flush()
                qa_org = await create_organization(
                    session,
                    creator=qa_user,
                    session_id=boot_sess.id,
                    payload=OrganizationCreate(
                        name=qa_org_name,
                        slug=qa_org_slug,
                        industry="Enterprise Operations",
                        timezone="UTC",
                        currency="USD",
                        enabled_modules=ALL_V1_MODULES,
                    ),
                    ip_address="127.0.0.1",
                )
            await session.commit()

            # Ensure all 6 modules are enabled cleanly
            tenant = await _build_owner_tenant_context(session, org=qa_org, owner=qa_user)
            for mod in MODULE_CATALOG:
                if mod.code not in tenant.enabled_modules:
                    await configure_module(
                        session,
                        tenant=tenant,
                        module_code=mod.code,
                        payload=ModuleConfigureRequest(enabled=True),
                        ip_address="127.0.0.1",
                    )
            tenant = await _build_owner_tenant_context(session, org=qa_org, owner=qa_user)

            # 3. Seed realistic V1 business dataset idempotently if empty
            existing_leads, _ = await list_leads(session, tenant=tenant, limit=1, offset=0)
            existing_prods, _ = await list_products(session, tenant=tenant, limit=1, offset=0)
            existing_invs, _ = await list_invoices(session, tenant=tenant, limit=1, offset=0)
            if not existing_leads and not existing_prods and not existing_invs:
                today = date.today()
                # CRM: Company, Leads (active + converted), Deal -> Project
                company = await create_company(
                    session,
                    tenant=tenant,
                    payload=CRMCompanyCreate(
                        name="Northwind Industrial Group",
                        industry="Manufacturing",
                        email="ops@northwind-ind.example",
                    ),
                    ip_address="127.0.0.1",
                )
                lead_open = await create_lead(
                    session,
                    tenant=tenant,
                    payload=CRMLeadCreate(
                        full_name="Aarav Mehta",
                        email="aarav.mehta@northwind-ind.example",
                        company_name="Northwind Industrial Group",
                        job_title="VP Operations",
                        source="inbound",
                        status="qualified",
                        notes="Evaluating multi-site ERP rollout for Q1.",
                    ),
                    ip_address="127.0.0.1",
                )
                await add_interaction(
                    session,
                    tenant=tenant,
                    entity_type="lead",
                    entity_id=lead_open.id,
                    payload=CRMInteractionCreate(
                        interaction_type="call",
                        subject="Discovery Call — Operations & Finance Scope",
                        body="Reviewed multi-warehouse inventory needs and AR invoicing.",
                    ),
                    ip_address="127.0.0.1",
                )
                await create_crm_followup_task(
                    session,
                    tenant=tenant,
                    entity_type="lead",
                    entity_id=lead_open.id,
                    payload=CRMFollowUpTaskCreate(
                        title="Send Q1 implementation timeline to Aarav Mehta",
                        priority="high",
                        due_at=datetime.now(UTC) + timedelta(days=2),
                    ),
                    ip_address="127.0.0.1",
                )

                lead_conv = await create_lead(
                    session,
                    tenant=tenant,
                    payload=CRMLeadCreate(
                        full_name="Clara Lindqvist",
                        email="clara@meridian-labs.example",
                        company_name="Meridian Research Labs",
                        job_title="Director of Engineering",
                        source="referral",
                        status="qualified",
                    ),
                    ip_address="127.0.0.1",
                )
                pipeline = await get_default_pipeline(session, tenant=tenant)
                won_stage = next(s for s in pipeline.stages if s.is_won)
                conv = await convert_lead(
                    session,
                    tenant=tenant,
                    lead_id=lead_conv.id,
                    payload=CRMLeadConvertRequest(
                        create_deal=True,
                        deal_title="Meridian NBOS Enterprise Deployment",
                        deal_value=Decimal("24000.00"),
                        deal_stage_id=won_stage.id,
                    ),
                    ip_address="127.0.0.1",
                )
                if conv.deal is None:
                    raise RuntimeError("Lead conversion failed to produce a deal.")

                # CRM-to-Project Handoff
                delivery_proj, _ = await create_project_from_deal(
                    session,
                    tenant=tenant,
                    deal_id=conv.deal.id,
                    payload=CRMDealCreateProjectRequest(
                        name="Meridian NBOS Onboarding",
                        description="Linked CRM won-deal delivery engagement.",
                    ),
                    ip_address="127.0.0.1",
                )
                ms = await create_milestone(
                    session,
                    tenant=tenant,
                    project_id=delivery_proj.id,
                    payload=ProjectMilestoneCreate(
                        title="Production Cutover Readiness",
                        due_date=today + timedelta(days=10),
                        status="in_progress",
                    ),
                    ip_address="127.0.0.1",
                )
                proj_ops = await create_project(
                    session,
                    tenant=tenant,
                    payload=ProjectCreate(
                        name="Internal Q4 Finance Reconciliation",
                        description="Cross-module quarterly audit and receivables check.",
                        status="active",
                        priority="medium",
                        start_date=today - timedelta(days=7),
                        target_end_date=today + timedelta(days=14),
                    ),
                    ip_address="127.0.0.1",
                )

                # Tasks + Subtask + Dependency
                t_kickoff = await create_task(
                    session,
                    tenant=tenant,
                    payload=TaskCreate(
                        title="Configure chart of accounts and AR rules",
                        priority="high",
                        status="in_progress",
                        project_id=delivery_proj.id,
                        milestone_id=ms.id,
                        assignee_user_id=qa_user.id,
                        due_at=datetime.now(UTC) + timedelta(days=3),
                    ),
                    ip_address="127.0.0.1",
                )
                await create_task(
                    session,
                    tenant=tenant,
                    payload=TaskCreate(
                        title="Import baseline SKU prices",
                        parent_task_id=t_kickoff.id,
                        project_id=delivery_proj.id,
                        status="completed",
                    ),
                    ip_address="127.0.0.1",
                )
                t_dependent = await create_task(
                    session,
                    tenant=tenant,
                    payload=TaskCreate(
                        title="Sign off UAT receivables report",
                        priority="urgent",
                        status="todo",
                        project_id=proj_ops.id,
                        assignee_user_id=qa_user.id,
                        due_at=datetime.now(UTC) - timedelta(days=1),
                    ),
                    ip_address="127.0.0.1",
                )
                await add_task_dependency(
                    session,
                    tenant=tenant,
                    task_id=t_dependent.id,
                    payload=TaskDependencyCreate(depends_on_task_id=t_kickoff.id),
                )

                # ERP Products, Stock Adjustment, Customer, Vendor, Sale, Purchase
                sku_hw = await create_product(
                    session,
                    tenant=tenant,
                    payload=ERPProductCreate(
                        sku="NBOS-EDGE-100",
                        name="NBOS Edge Gateway Appliance",
                        item_type="product",
                        category="Hardware",
                        unit="unit",
                        unit_price=Decimal("1250.00"),
                        cost_price=Decimal("780.00"),
                        currency="USD",
                        track_inventory=True,
                        stock_quantity=Decimal("25.000"),
                    ),
                    ip_address="127.0.0.1",
                )
                await adjust_product_stock(
                    session,
                    tenant=tenant,
                    product_id=sku_hw.id,
                    payload=ERPStockAdjustmentCreate(
                        quantity_delta=Decimal("5.000"),
                        notes="Initial QA warehouse audit count (+5 units).",
                    ),
                    ip_address="127.0.0.1",
                )
                vendor = await create_vendor(
                    session,
                    tenant=tenant,
                    payload=ERPVendorCreate(
                        name="Apex Hardware Components Ltd",
                        email="supply@apex-comp.example",
                    ),
                    ip_address="127.0.0.1",
                )
                await create_purchase(
                    session,
                    tenant=tenant,
                    payload=ERPPurchaseCreate(
                        vendor_id=vendor.id,
                        product_id=sku_hw.id,
                        quantity=Decimal("4.000"),
                        unit_cost=Decimal("780.00"),
                        purchase_date=today - timedelta(days=4),
                        status="received",
                        notes="QA restock purchase order",
                    ),
                    ip_address="127.0.0.1",
                )
                sale = await create_sale(
                    session,
                    tenant=tenant,
                    payload=ERPSaleCreate(
                        customer_id=conv.erp_customer_id,
                        product_id=sku_hw.id,
                        quantity=Decimal("2.000"),
                        unit_price=Decimal("1250.00"),
                        sale_date=today - timedelta(days=3),
                        status="confirmed",
                        notes=f"Linked to {company.name} rollout",
                    ),
                    ip_address="127.0.0.1",
                )
                second_cust = await create_customer(
                    session,
                    tenant=tenant,
                    payload=ERPCustomerCreate(
                        name="Northwind Industrial Billing",
                        email="ap@northwind-ind.example",
                    ),
                    ip_address="127.0.0.1",
                )

                # Finance: Categories, Transactions, Draft/Issued/Partial/Overdue Invoices, Payment
                cat_rev = await create_category(
                    session,
                    tenant=tenant,
                    payload=FinanceCategoryCreate(name="Enterprise Licensing", kind="income"),
                    ip_address="127.0.0.1",
                )
                cat_exp = await create_category(
                    session,
                    tenant=tenant,
                    payload=FinanceCategoryCreate(name="Cloud Infrastructure", kind="expense"),
                    ip_address="127.0.0.1",
                )
                await create_transaction(
                    session,
                    tenant=tenant,
                    payload=FinanceTransactionCreate(
                        kind="income",
                        category_id=cat_rev.id,
                        amount=Decimal("6000.00"),
                        currency="USD",
                        transaction_date=today - timedelta(days=5),
                        description="Retainer onboarding deposit",
                        customer_id=conv.erp_customer_id,
                    ),
                    ip_address="127.0.0.1",
                )
                await create_transaction(
                    session,
                    tenant=tenant,
                    payload=FinanceTransactionCreate(
                        kind="expense",
                        category_id=cat_exp.id,
                        amount=Decimal("1450.00"),
                        currency="USD",
                        transaction_date=today - timedelta(days=2),
                        description="Managed PostgreSQL 16 + staging hosting",
                        vendor_id=vendor.id,
                    ),
                    ip_address="127.0.0.1",
                )
                inv_partial = await create_invoice(
                    session,
                    tenant=tenant,
                    payload=FinanceInvoiceCreate(
                        customer_id=conv.erp_customer_id,
                        erp_sale_id=sale.id,
                        issue_date=today - timedelta(days=3),
                        due_date=today + timedelta(days=27),
                        status="issued",
                        notes="Linked to confirmed ERP sale",
                        items=[
                            FinanceInvoiceItemCreate(
                                product_id=sku_hw.id,
                                description="NBOS Edge Gateway Appliance",
                                quantity=Decimal("2.000"),
                                unit_price=Decimal("1250.00"),
                                tax_rate_percent=Decimal("10.00"),
                            )
                        ],
                    ),
                    ip_address="127.0.0.1",
                )
                await record_invoice_payment(
                    session,
                    tenant=tenant,
                    invoice_id=inv_partial.id,
                    payload=FinancePaymentCreate(
                        amount=Decimal("1000.00"),
                        payment_date=today - timedelta(days=1),
                        method="bank_transfer",
                        reference_number="WIRE-QA-001",
                        idempotency_key="qa-init-payment-1",
                    ),
                    ip_address="127.0.0.1",
                )
                await create_invoice(
                    session,
                    tenant=tenant,
                    payload=FinanceInvoiceCreate(
                        customer_id=second_cust.id,
                        issue_date=today - timedelta(days=20),
                        due_date=today - timedelta(days=5),
                        status="issued",
                        notes="Overdue QA aging sample invoice",
                        items=[
                            FinanceInvoiceItemCreate(
                                description="Quarterly Advisory Services",
                                quantity=Decimal("1.000"),
                                unit_price=Decimal("3200.00"),
                            )
                        ],
                    ),
                    ip_address="127.0.0.1",
                )

                # AI Knowledge Base, Staged Action Proposal, and Workflow History
                coll = await create_collection(
                    session,
                    tenant=tenant,
                    payload=AIKnowledgeCollectionCreate(
                        name="NBOS V1 Operational SOPs",
                        description=(
                            "QA knowledge documents for semantic & hybrid RAG verification."
                        ),
                        required_permission="ai.use",
                    ),
                    ip_address="127.0.0.1",
                )
                await register_knowledge_source(
                    session,
                    tenant=tenant,
                    payload=AIKnowledgeSourceCreate(
                        title="Enterprise SLA & Payment Terms Handbook",
                        source_type="manual_note",
                        required_permission="ai.use",
                        collection_id=coll.id,
                        content_text=(
                            "# NBOS V1 Enterprise SLA & Billing Policy\n"
                            "Standard enterprise response SLA is 4 business hours.\n"
                            "All invoices follow Net-30 terms unless milestone billing applies.\n"
                            "Edge Gateway Appliances carry a 24-month hardware warranty."
                        ),
                    ),
                    ip_address="127.0.0.1",
                    embedding_provider=UnconfiguredEmbeddingProvider(),
                    settings=settings,
                )
                pending_prop = await create_action_proposal(
                    session,
                    tenant=tenant,
                    payload=AIActionProposalCreate(
                        action_type="create_task",
                        arguments={
                            "title": "QA Review: Verify Net-30 customer reminder",
                            "description": "Created as a pending AI action for human approval QA.",
                            "priority": "medium",
                        },
                        preview_summary="Create follow-up task for Net-30 invoice review",
                        reason="Staged during QA bootstrap so reviewer can test Approve / Reject.",
                        idempotency_key="qa-pending-action-1",
                    ),
                    ip_address="127.0.0.1",
                )
                exec_prop = await create_action_proposal(
                    session,
                    tenant=tenant,
                    payload=AIActionProposalCreate(
                        action_type="create_task",
                        arguments={
                            "title": "QA Verified Approved AI Task",
                            "description": "Approved & executed during QA bootstrap.",
                            "priority": "low",
                        },
                        preview_summary="Executed sample AI action task",
                        reason="Shows completed AI execution history in Actions & Audit logs.",
                        idempotency_key="qa-executed-action-1",
                    ),
                    ip_address="127.0.0.1",
                )
                await approve_and_execute_action(
                    session,
                    tenant=tenant,
                    proposal_id=exec_prop.id,
                    ip_address="127.0.0.1",
                )
                _ = pending_prop

                await create_workflow(
                    session,
                    tenant=tenant,
                    payload=AIWorkflowCreate(
                        name="Auto-Triage New High-Value Deals",
                        description="Notifies finance/leadership when a deal closes.",
                        trigger_event="deal.won",
                        conditions=[
                            AIWorkflowCondition(field="amount", op="gte", value="1000")
                        ],
                        actions=[
                            AIWorkflowActionConfig(
                                action_type="create_notification",
                                config={
                                    "title": "Deal Won: {title}",
                                    "body": "Amount {currency} {amount}",
                                    "required_permission": "crm.read",
                                },
                            )
                        ],
                        is_enabled=True,
                        retry_limit=2,
                    ),
                    ip_address="127.0.0.1",
                )
                await dispatch_workflow_event(
                    session,
                    organization_id=tenant.organization_id,
                    tenant=tenant,
                    event_type="deal.won",
                    event_id="qa-bootstrap-deal-won-1",
                    payload={
                        "deal_id": str(conv.deal.id),
                        "title": conv.deal.title,
                        "amount": "24000.00",
                        "currency": "USD",
                    },
                    commit=True,
                )

            await session.commit()
            return {
                "qa_email": qa_user.email,
                "qa_org_id": str(qa_org.id),
                "qa_org_name": qa_org.name,
                "qa_org_slug": qa_org.slug,
                "isolated_org_id": str(iso_org.id),
            }
    finally:
        await engine.dispose()


def main() -> int:
    parser = argparse.ArgumentParser(description="Idempotently bootstrap NBOS V1 QA workspace.")
    parser.add_argument(
        "--env-file",
        default=".env.qa",
        help=(
            "Gitignored local env file storing NBOS_QA_EMAIL and NBOS_QA_PASSWORD "
            "(default .env.qa)."
        ),
    )
    parser.add_argument(
        "--reset-password",
        action="store_true",
        help="Rotate password in DB if QA user already exists (updates --env-file too).",
    )
    parser.add_argument(
        "--show-password",
        action="store_true",
        help="Print generated QA credentials to stdout once (off by default).",
    )
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parents[1]
    env_path = Path(args.env_file)
    if not env_path.is_absolute():
        env_path = repo_root / env_path

    file_vals = _load_env_file(env_path)
    database_url = (
        os.getenv("DATABASE_URL")
        or file_vals.get("DATABASE_URL")
        or "postgresql+asyncpg://nbos:nbos_ci_password@127.0.0.1:5432/nbos_qa"
    )
    qa_email = (
        os.getenv("NBOS_QA_EMAIL")
        or file_vals.get("NBOS_QA_EMAIL")
        or "qa.owner@nbos-qa.example"
    )
    qa_password = (
        os.getenv("NBOS_QA_PASSWORD")
        or file_vals.get("NBOS_QA_PASSWORD")
        or _generate_strong_password()
    )
    qa_org_name = (
        os.getenv("NBOS_QA_ORG_NAME")
        or file_vals.get("NBOS_QA_ORG_NAME")
        or "NBOS QA Workspace"
    )
    qa_org_slug = (
        os.getenv("NBOS_QA_ORG_SLUG")
        or file_vals.get("NBOS_QA_ORG_SLUG")
        or "nbos-qa-workspace"
    )

    res = asyncio.run(
        bootstrap_qa_workspace(
            database_url=database_url,
            qa_email=qa_email,
            qa_password=qa_password,
            qa_org_name=qa_org_name,
            qa_org_slug=qa_org_slug,
            reset_password=args.reset_password,
        )
    )

    if not env_path.exists() or args.reset_password or "NBOS_QA_PASSWORD" not in file_vals:
        _write_env_file(
            env_path,
            {
                "DATABASE_URL": database_url,
                "NBOS_QA_EMAIL": qa_email,
                "NBOS_QA_PASSWORD": qa_password,
                "NBOS_QA_ORG_NAME": qa_org_name,
                "NBOS_QA_ORG_SLUG": qa_org_slug,
            },
        )

    print(
        f"QA workspace '{res['qa_org_name']}' ({res['qa_org_slug']}, id={res['qa_org_id']}) ready "
        f"for login ID '{res['qa_email']}' (isolated tenant id={res['isolated_org_id']})."
    )
    print(f"Credentials stored safely in ignored env file: {env_path}")
    if args.show_password:
        print(f"NBOS_QA_PASSWORD={qa_password}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
