"""Tenant-isolated, RBAC- and module-gated global entity search service."""

from __future__ import annotations

from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.db.models import (
    CRMCompany,
    CRMContact,
    CRMDeal,
    CRMLead,
    ERPCustomer,
    ERPProduct,
    ERPPurchaseRecord,
    ERPSaleRecord,
    ERPVendor,
    FinanceInvoice,
    FinancePayment,
    FinanceTransaction,
    HelpdeskTicket,
    HREmployee,
    HRJobOpening,
    MarketingCampaign,
    Project,
    ProjectMilestone,
    PurchaseOrder,
    Task,
    Warehouse,
)
from nbos.db.repository import TenantContext
from nbos.schemas.search import GlobalSearchResponse, SearchResultGroup, SearchResultItem
from nbos.services._helpers import escape_like
from nbos.services.project_service import accessible_project_clause, list_projects
from nbos.services.task_service import accessible_task_clause


async def global_workspace_search(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    query: str,
    limit_per_group: int = 5,
) -> GlobalSearchResponse:
    cleaned = query.strip()
    if not cleaned:
        return GlobalSearchResponse(query="", total=0, groups=[])

    pattern = f"%{escape_like(cleaned)}%"
    groups: list[SearchResultGroup] = []

    # 1. Tasks (object-level RBAC enforced for project-linked tasks)
    if "tasks" in tenant.enabled_modules and "tasks.read" in tenant.permissions:
        task_filters: list[ColumnElement[bool]] = [
            Task.organization_id == tenant.organization_id,
            or_(
                Task.title.ilike(pattern, escape="\\"),
                Task.description.ilike(pattern, escape="\\"),
            ),
        ]
        task_vis = accessible_task_clause(tenant)
        if task_vis is not None:
            task_filters.append(task_vis)
        task_rows = (
            (
                await session.execute(
                    select(Task)
                    .where(*task_filters)
                    .order_by(Task.updated_at.desc())
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        if task_rows:
            groups.append(
                SearchResultGroup(
                    group_key="tasks",
                    label="Tasks",
                    items=[
                        SearchResultItem(
                            id=str(t.id),
                            entity_type="task",
                            module_code="tasks",
                            title=t.title,
                            subtitle=f"{t.priority} priority · {t.source_module}",
                            badge=t.status.replace("_", " "),
                            href=f"/app/tasks/{t.id}",
                        )
                        for t in task_rows
                    ],
                )
            )

    # 2. Projects & Milestones (object-level project RBAC strictly preserved)
    if "projects" in tenant.enabled_modules and "projects.read" in tenant.permissions:
        project_rows, _ = await list_projects(
            session,
            tenant=tenant,
            search=cleaned,
            limit=limit_per_group,
            offset=0,
        )
        proj_items: list[SearchResultItem] = [
            SearchResultItem(
                id=str(p.id),
                entity_type="project",
                module_code="projects",
                title=f"{p.code} — {p.name}",
                subtitle=p.customer_name or f"{p.progress_percent}% complete",
                badge=p.status.replace("_", " "),
                href=f"/app/projects/{p.id}",
            )
            for p in project_rows
        ]
        ms_filters: list[ColumnElement[bool]] = [
            ProjectMilestone.organization_id == tenant.organization_id,
            or_(
                ProjectMilestone.title.ilike(pattern, escape="\\"),
                ProjectMilestone.description.ilike(pattern, escape="\\"),
            ),
        ]
        proj_vis = accessible_project_clause(tenant)
        if proj_vis is not None:
            accessible_ids_sub = select(Project.id).where(
                Project.organization_id == tenant.organization_id,
                proj_vis,
            )
            ms_filters.append(ProjectMilestone.project_id.in_(accessible_ids_sub))
        ms_rows = (
            (
                await session.execute(
                    select(ProjectMilestone)
                    .where(*ms_filters)
                    .options(selectinload(ProjectMilestone.project))
                    .order_by(ProjectMilestone.due_date.asc().nullslast())
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        for ms in ms_rows:
            proj_label = (
                f"{ms.project.code} — {ms.project.name}"
                if ms.project is not None
                else "Project milestone"
            )
            proj_items.append(
                SearchResultItem(
                    id=str(ms.id),
                    entity_type="milestone",
                    module_code="projects",
                    title=ms.title,
                    subtitle=f"Milestone · {proj_label}",
                    badge=ms.status,
                    href=f"/app/projects/{ms.project_id}?tab=milestones",
                )
            )
        if proj_items:
            groups.append(
                SearchResultGroup(
                    group_key="projects",
                    label="Projects",
                    items=proj_items,
                )
            )

    # 3. CRM (Leads, Deals, Contacts, Companies)
    if "crm" in tenant.enabled_modules and "crm.read" in tenant.permissions:
        crm_items: list[SearchResultItem] = []

        lead_rows = (
            (
                await session.execute(
                    select(CRMLead)
                    .where(
                        CRMLead.organization_id == tenant.organization_id,
                        CRMLead.is_archived.is_(False),
                        or_(
                            CRMLead.full_name.ilike(pattern, escape="\\"),
                            CRMLead.email.ilike(pattern, escape="\\"),
                            CRMLead.company_name.ilike(pattern, escape="\\"),
                        ),
                    )
                    .order_by(CRMLead.updated_at.desc())
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        for lead in lead_rows:
            crm_items.append(
                SearchResultItem(
                    id=str(lead.id),
                    entity_type="lead",
                    module_code="crm",
                    title=lead.full_name,
                    subtitle=lead.company_name or lead.email or lead.source,
                    badge=f"Lead · {lead.status}",
                    href=f"/app/crm/leads/{lead.id}",
                )
            )

        deal_rows = (
            (
                await session.execute(
                    select(CRMDeal)
                    .where(
                        CRMDeal.organization_id == tenant.organization_id,
                        CRMDeal.title.ilike(pattern, escape="\\"),
                    )
                    .options(selectinload(CRMDeal.stage), selectinload(CRMDeal.company))
                    .order_by(CRMDeal.updated_at.desc())
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        for deal in deal_rows:
            crm_items.append(
                SearchResultItem(
                    id=str(deal.id),
                    entity_type="deal",
                    module_code="crm",
                    title=deal.title,
                    subtitle=(
                        f"{deal.currency} {deal.value_amount}"
                        + (f" · {deal.company.name}" if deal.company else "")
                    ),
                    badge=deal.stage.name if deal.stage else deal.status,
                    href=f"/app/crm/deals/{deal.id}",
                )
            )

        contact_rows = (
            (
                await session.execute(
                    select(CRMContact)
                    .where(
                        CRMContact.organization_id == tenant.organization_id,
                        or_(
                            CRMContact.first_name.ilike(pattern, escape="\\"),
                            CRMContact.last_name.ilike(pattern, escape="\\"),
                            CRMContact.email.ilike(pattern, escape="\\"),
                            func.concat(CRMContact.first_name, " ", CRMContact.last_name).ilike(
                                pattern, escape="\\"
                            ),
                        ),
                    )
                    .options(selectinload(CRMContact.company))
                    .order_by(CRMContact.updated_at.desc())
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        for contact in contact_rows:
            full = f"{contact.first_name} {contact.last_name}".strip()
            fallback_sub = contact.company.name if contact.company else "CRM Contact"
            crm_items.append(
                SearchResultItem(
                    id=str(contact.id),
                    entity_type="contact",
                    module_code="crm",
                    title=full,
                    subtitle=contact.email or fallback_sub,
                    badge="Contact",
                    href=f"/app/crm/contacts/{contact.id}",
                )
            )

        company_rows = (
            (
                await session.execute(
                    select(CRMCompany)
                    .where(
                        CRMCompany.organization_id == tenant.organization_id,
                        or_(
                            CRMCompany.name.ilike(pattern, escape="\\"),
                            CRMCompany.industry.ilike(pattern, escape="\\"),
                        ),
                    )
                    .order_by(CRMCompany.updated_at.desc())
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        for company in company_rows:
            crm_items.append(
                SearchResultItem(
                    id=str(company.id),
                    entity_type="company",
                    module_code="crm",
                    title=company.name,
                    subtitle=company.industry or company.website or "CRM Company",
                    badge="Company",
                    href=f"/app/crm/companies/{company.id}",
                )
            )

        if crm_items:
            groups.append(
                SearchResultGroup(
                    group_key="crm",
                    label="CRM",
                    items=crm_items[: limit_per_group * 2],
                )
            )

    # 4. ERP Core (Customers, Products, Vendors)
    if "erp_core" in tenant.enabled_modules and "erp_core.read" in tenant.permissions:
        erp_items: list[SearchResultItem] = []

        cust_rows = (
            (
                await session.execute(
                    select(ERPCustomer)
                    .where(
                        ERPCustomer.organization_id == tenant.organization_id,
                        or_(
                            ERPCustomer.name.ilike(pattern, escape="\\"),
                            ERPCustomer.customer_code.ilike(pattern, escape="\\"),
                            ERPCustomer.company_name.ilike(pattern, escape="\\"),
                            ERPCustomer.email.ilike(pattern, escape="\\"),
                        ),
                    )
                    .order_by(ERPCustomer.updated_at.desc())
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        for cust in cust_rows:
            cust_meta = cust.company_name or cust.email or "Customer"
            erp_items.append(
                SearchResultItem(
                    id=str(cust.id),
                    entity_type="customer",
                    module_code="erp_core",
                    title=cust.name,
                    subtitle=f"{cust.customer_code} · {cust_meta}",
                    badge="Customer",
                    href=f"/app/erp/customers/{cust.id}",
                )
            )

        prod_rows = (
            (
                await session.execute(
                    select(ERPProduct)
                    .where(
                        ERPProduct.organization_id == tenant.organization_id,
                        or_(
                            ERPProduct.name.ilike(pattern, escape="\\"),
                            ERPProduct.sku.ilike(pattern, escape="\\"),
                            ERPProduct.category.ilike(pattern, escape="\\"),
                        ),
                    )
                    .order_by(ERPProduct.updated_at.desc())
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        for prod in prod_rows:
            erp_items.append(
                SearchResultItem(
                    id=str(prod.id),
                    entity_type="product",
                    module_code="erp_core",
                    title=prod.name,
                    subtitle=f"{prod.sku} · {prod.currency} {prod.unit_price}",
                    badge=prod.item_type,
                    href=f"/app/erp/products/{prod.id}",
                )
            )

        vendor_rows = (
            (
                await session.execute(
                    select(ERPVendor)
                    .where(
                        ERPVendor.organization_id == tenant.organization_id,
                        or_(
                            ERPVendor.name.ilike(pattern, escape="\\"),
                            ERPVendor.vendor_code.ilike(pattern, escape="\\"),
                        ),
                    )
                    .order_by(ERPVendor.updated_at.desc())
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        for vendor in vendor_rows:
            erp_items.append(
                SearchResultItem(
                    id=str(vendor.id),
                    entity_type="vendor",
                    module_code="erp_core",
                    title=vendor.name,
                    subtitle=f"{vendor.vendor_code} · {vendor.category}",
                    badge="Vendor",
                    href="/app/erp",
                )
            )

        sale_rows = (
            (
                await session.execute(
                    select(ERPSaleRecord)
                    .where(
                        ERPSaleRecord.organization_id == tenant.organization_id,
                        ERPSaleRecord.reference_number.ilike(pattern, escape="\\"),
                    )
                    .options(selectinload(ERPSaleRecord.customer))
                    .order_by(ERPSaleRecord.sale_date.desc())
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        for sale in sale_rows:
            cust_name = sale.customer.name if sale.customer else "Customer"
            erp_items.append(
                SearchResultItem(
                    id=str(sale.id),
                    entity_type="sale",
                    module_code="erp_core",
                    title=sale.reference_number,
                    subtitle=f"{cust_name} · {sale.total_amount}",
                    badge=f"Sale · {sale.status}",
                    href=f"/app/erp/sales/{sale.id}",
                )
            )

        purchase_rows = (
            (
                await session.execute(
                    select(ERPPurchaseRecord)
                    .where(
                        ERPPurchaseRecord.organization_id == tenant.organization_id,
                        ERPPurchaseRecord.reference_number.ilike(pattern, escape="\\"),
                    )
                    .options(selectinload(ERPPurchaseRecord.vendor))
                    .order_by(ERPPurchaseRecord.purchase_date.desc())
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        for pur in purchase_rows:
            vnd_name = pur.vendor.name if pur.vendor else "Vendor"
            erp_items.append(
                SearchResultItem(
                    id=str(pur.id),
                    entity_type="purchase",
                    module_code="erp_core",
                    title=pur.reference_number,
                    subtitle=f"{vnd_name} · {pur.total_amount}",
                    badge=f"Purchase · {pur.status}",
                    href="/app/erp",
                )
            )

        if erp_items:
            groups.append(
                SearchResultGroup(
                    group_key="erp_core",
                    label="ERP Core",
                    items=erp_items[: limit_per_group * 2],
                )
            )

    # 5. Finance (Invoices & Transactions)
    if "finance" in tenant.enabled_modules and "finance.read" in tenant.permissions:
        fin_items: list[SearchResultItem] = []

        inv_rows = (
            (
                await session.execute(
                    select(FinanceInvoice)
                    .outerjoin(ERPCustomer, FinanceInvoice.customer_id == ERPCustomer.id)
                    .where(
                        FinanceInvoice.organization_id == tenant.organization_id,
                        or_(
                            FinanceInvoice.invoice_number.ilike(pattern, escape="\\"),
                            FinanceInvoice.notes.ilike(pattern, escape="\\"),
                            ERPCustomer.name.ilike(pattern, escape="\\"),
                        ),
                    )
                    .options(selectinload(FinanceInvoice.customer))
                    .order_by(FinanceInvoice.issue_date.desc())
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        for inv in inv_rows:
            cust_label = inv.customer.name if inv.customer else "Customer"
            fin_items.append(
                SearchResultItem(
                    id=str(inv.id),
                    entity_type="invoice",
                    module_code="finance",
                    title=inv.invoice_number,
                    subtitle=f"{cust_label} · {inv.currency} {inv.total_amount}",
                    badge=inv.status.replace("_", " "),
                    href=f"/app/finance/invoices/{inv.id}",
                )
            )

        tx_rows = (
            (
                await session.execute(
                    select(FinanceTransaction)
                    .where(
                        FinanceTransaction.organization_id == tenant.organization_id,
                        FinanceTransaction.description.ilike(pattern, escape="\\"),
                    )
                    .order_by(FinanceTransaction.transaction_date.desc())
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        for tx in tx_rows:
            fin_items.append(
                SearchResultItem(
                    id=str(tx.id),
                    entity_type="transaction",
                    module_code="finance",
                    title=tx.description,
                    subtitle=f"{tx.transaction_date.isoformat()} · {tx.currency} {tx.amount}",
                    badge=tx.kind,
                    href="/app/finance",
                )
            )

        pay_rows = (
            await session.execute(
                select(FinancePayment, FinanceInvoice)
                .join(FinanceInvoice, FinanceInvoice.id == FinancePayment.invoice_id)
                .where(
                    FinancePayment.organization_id == tenant.organization_id,
                    or_(
                        FinancePayment.reference.ilike(pattern, escape="\\"),
                        FinancePayment.notes.ilike(pattern, escape="\\"),
                        FinanceInvoice.invoice_number.ilike(pattern, escape="\\"),
                    ),
                )
                .order_by(FinancePayment.payment_date.desc())
                .limit(limit_per_group)
            )
        ).all()
        for pay, pay_inv in pay_rows:
            pay_label = pay.reference or f"Payment on {pay_inv.invoice_number}"
            fin_items.append(
                SearchResultItem(
                    id=str(pay.id),
                    entity_type="payment",
                    module_code="finance",
                    title=pay_label,
                    subtitle=f"{pay_inv.invoice_number} · {pay_inv.currency} {pay.amount}",
                    badge=pay.method.replace("_", " "),
                    href=f"/app/finance/invoices/{pay_inv.id}",
                )
            )

        if fin_items:
            groups.append(
                SearchResultGroup(
                    group_key="finance",
                    label="Finance",
                    items=fin_items[: limit_per_group * 2],
                )
            )

    # 6. HRMS — public directory fields ONLY (never PII, never salary, never payroll!)
    if "hrms" in tenant.enabled_modules and "hr.employees.read" in tenant.permissions:
        emp_rows = (
            (
                await session.execute(
                    select(HREmployee)
                    .where(
                        HREmployee.organization_id == tenant.organization_id,
                        or_(
                            HREmployee.first_name.ilike(pattern, escape="\\"),
                            HREmployee.last_name.ilike(pattern, escape="\\"),
                            HREmployee.employee_code.ilike(pattern, escape="\\"),
                            HREmployee.job_title.ilike(pattern, escape="\\"),
                        ),
                    )
                    .order_by(HREmployee.employee_code.asc())
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        hr_items: list[SearchResultItem] = [
            SearchResultItem(
                id=str(e.id),
                entity_type="employee",
                module_code="hrms",
                title=f"{e.first_name} {e.last_name}".strip(),
                subtitle=f"{e.employee_code} · {e.job_title or e.employment_type}",
                badge=e.employment_status.replace("_", " "),
                href="/app/hrms",
            )
            for e in emp_rows
        ]
        if "hr.recruitment.read" in tenant.permissions:
            job_rows = (
                (
                    await session.execute(
                        select(HRJobOpening)
                        .where(
                            HRJobOpening.organization_id == tenant.organization_id,
                            or_(
                                HRJobOpening.title.ilike(pattern, escape="\\"),
                                HRJobOpening.code.ilike(pattern, escape="\\"),
                            ),
                        )
                        .limit(limit_per_group)
                    )
                )
                .scalars()
                .all()
            )
            for j in job_rows:
                hr_items.append(
                    SearchResultItem(
                        id=str(j.id),
                        entity_type="job_opening",
                        module_code="hrms",
                        title=f"{j.code} — {j.title}",
                        subtitle=j.location or j.employment_type,
                        badge=j.status,
                        href="/app/hrms",
                    )
                )
        if hr_items:
            groups.append(
                SearchResultGroup(
                    group_key="hrms", label="HRMS", items=hr_items[: limit_per_group * 2]
                )
            )

    # 7. Warehouses
    if "warehouse" in tenant.enabled_modules and "warehouse.read" in tenant.permissions:
        wh_rows = (
            (
                await session.execute(
                    select(Warehouse)
                    .where(
                        Warehouse.organization_id == tenant.organization_id,
                        or_(
                            Warehouse.name.ilike(pattern, escape="\\"),
                            Warehouse.code.ilike(pattern, escape="\\"),
                        ),
                    )
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        if wh_rows:
            groups.append(
                SearchResultGroup(
                    group_key="warehouse",
                    label="Warehouses",
                    items=[
                        SearchResultItem(
                            id=str(w.id),
                            entity_type="warehouse",
                            module_code="warehouse",
                            title=f"{w.code} — {w.name}",
                            subtitle=w.city or w.warehouse_type,
                            badge="Warehouse",
                            href="/app/warehouse",
                        )
                        for w in wh_rows
                    ],
                )
            )

    # 8. Procurement (PO numbers only)
    if "procurement" in tenant.enabled_modules and "procurement.read" in tenant.permissions:
        po_rows = (
            (
                await session.execute(
                    select(PurchaseOrder)
                    .where(
                        PurchaseOrder.organization_id == tenant.organization_id,
                        PurchaseOrder.po_number.ilike(pattern, escape="\\"),
                    )
                    .options(selectinload(PurchaseOrder.vendor))
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        if po_rows:
            groups.append(
                SearchResultGroup(
                    group_key="procurement",
                    label="Procurement",
                    items=[
                        SearchResultItem(
                            id=str(p.id),
                            entity_type="purchase_order",
                            module_code="procurement",
                            title=p.po_number,
                            subtitle=(
                                f"{p.vendor.name if p.vendor else 'Supplier'} · "
                                f"{p.currency} {p.total_amount}"
                            ),
                            badge=p.status.replace("_", " "),
                            href="/app/procurement",
                        )
                        for p in po_rows
                    ],
                )
            )

    # 9. Marketing Campaigns
    if "marketing" in tenant.enabled_modules and "marketing.read" in tenant.permissions:
        camp_rows = (
            (
                await session.execute(
                    select(MarketingCampaign)
                    .where(
                        MarketingCampaign.organization_id == tenant.organization_id,
                        or_(
                            MarketingCampaign.name.ilike(pattern, escape="\\"),
                            MarketingCampaign.code.ilike(pattern, escape="\\"),
                        ),
                    )
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        if camp_rows:
            groups.append(
                SearchResultGroup(
                    group_key="marketing",
                    label="Marketing",
                    items=[
                        SearchResultItem(
                            id=str(c.id),
                            entity_type="campaign",
                            module_code="marketing",
                            title=f"{c.code} — {c.name}",
                            subtitle=c.channel,
                            badge=c.status,
                            href="/app/marketing",
                        )
                        for c in camp_rows
                    ],
                )
            )

    # 10. Helpdesk Tickets (subject/ticket_number ONLY — NEVER internal notes!)
    if "helpdesk" in tenant.enabled_modules and "helpdesk.read" in tenant.permissions:
        tkt_rows = (
            (
                await session.execute(
                    select(HelpdeskTicket)
                    .where(
                        HelpdeskTicket.organization_id == tenant.organization_id,
                        or_(
                            HelpdeskTicket.ticket_number.ilike(pattern, escape="\\"),
                            HelpdeskTicket.subject.ilike(pattern, escape="\\"),
                        ),
                    )
                    .limit(limit_per_group)
                )
            )
            .scalars()
            .all()
        )
        if tkt_rows:
            groups.append(
                SearchResultGroup(
                    group_key="helpdesk",
                    label="Helpdesk",
                    items=[
                        SearchResultItem(
                            id=str(t.id),
                            entity_type="ticket",
                            module_code="helpdesk",
                            title=f"{t.ticket_number} — {t.subject}",
                            subtitle=f"{t.priority} priority · {t.category}",
                            badge=t.status.replace("_", " "),
                            href="/app/helpdesk",
                        )
                        for t in tkt_rows
                    ],
                )
            )

    total = sum(len(g.items) for g in groups)
    return GlobalSearchResponse(query=cleaned, total=total, groups=groups)
