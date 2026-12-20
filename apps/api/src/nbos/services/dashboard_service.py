"""Cross-module dashboard summary service enforcing module enablement and RBAC."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.errors import ValidationError
from nbos.db.models import (
    AuditEvent,
    CRMInteraction,
    CRMLead,
    ProjectActivity,
    ProjectMilestone,
    Task,
    TaskActivity,
    User,
)
from nbos.db.repository import TenantContext
from nbos.schemas.crm import CRMInteractionRead
from nbos.schemas.dashboard import (
    CRMDashboardHighlights,
    DashboardActivityItem,
    DashboardAttentionItem,
    DashboardMilestoneItem,
    DashboardSummaryRead,
    FinanceDashboardHighlights,
    ProjectDashboardSummary,
    TaskCompletionTrendPoint,
    TaskDashboardSummary,
)
from nbos.services._helpers import as_utc, org_today, safe_zoneinfo
from nbos.services.crm_service import (
    get_crm_analytics,
    list_deals,
    list_leads,
)
from nbos.services.erp_service import get_erp_summary
from nbos.services.finance_service import (
    get_finance_summary,
    list_invoices,
    list_transactions,
)
from nbos.services.project_service import list_projects
from nbos.services.task_service import accessible_task_clause, list_tasks


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def _safe_entity_href(
    *,
    entity_type: str,
    entity_id: str,
    tenant: TenantContext,
) -> tuple[str, str | None]:
    """Resolve module code and safe clickable href only when caller can view that module."""
    mapping: dict[str, tuple[str, str, str]] = {
        "task": ("tasks", "tasks.read", f"/app/tasks/{entity_id}"),
        "task_label": ("tasks", "tasks.read", "/app/tasks"),
        "task_dependency": ("tasks", "tasks.read", f"/app/tasks/{entity_id}"),
        "project": ("projects", "projects.read", f"/app/projects/{entity_id}"),
        "project_milestone": ("projects", "projects.read", f"/app/projects/{entity_id}"),
        "crm_lead": ("crm", "crm.read", f"/app/crm/leads/{entity_id}"),
        "lead": ("crm", "crm.read", f"/app/crm/leads/{entity_id}"),
        "crm_deal": ("crm", "crm.read", f"/app/crm/deals/{entity_id}"),
        "deal": ("crm", "crm.read", f"/app/crm/deals/{entity_id}"),
        "crm_contact": ("crm", "crm.read", f"/app/crm/contacts/{entity_id}"),
        "crm_company": ("crm", "crm.read", f"/app/crm/companies/{entity_id}"),
        "finance_invoice": ("finance", "finance.read", f"/app/finance/invoices/{entity_id}"),
        "finance_transaction": ("finance", "finance.read", "/app/finance"),
        "finance_category": ("finance", "finance.read", "/app/finance"),
        "erp_product": ("erp_core", "erp_core.read", f"/app/erp/products/{entity_id}"),
        "erp_customer": ("erp_core", "erp_core.read", f"/app/erp/customers/{entity_id}"),
        "erp_vendor": ("erp_core", "erp_core.read", "/app/erp"),
        "erp_sale": ("erp_core", "erp_core.read", f"/app/erp/sales/{entity_id}"),
        "erp_purchase": ("erp_core", "erp_core.read", "/app/erp"),
        "erp_department": ("erp_core", "erp_core.read", "/app/erp"),
        "ai_knowledge_source": ("ai_assistant", "ai.use", f"/app/ai/knowledge/{entity_id}"),
        "ai_knowledge_collection": ("ai_assistant", "ai.use", "/app/ai/knowledge"),
        "ai_action_proposal": ("ai_assistant", "ai.use", "/app/ai/actions"),
        "ai_agent_run": ("ai_assistant", "ai.use", "/app/ai/agents"),
        "ai_workflow": ("ai_assistant", "ai.workflows.read", "/app/ai/workflows"),
        "mcp_server": ("platform", "integrations.read", "/app/integrations"),
        "mcp_tool": ("platform", "integrations.read", "/app/integrations"),
        "hr_employee": ("hrms", "hr.employees.read", "/app/hrms"),
        "hr_attendance": ("hrms", "hr.attendance.read", "/app/hrms"),
        "hr_leave_request": ("hrms", "hr.leave.read", "/app/hrms"),
        "hr_job_opening": ("hrms", "hr.recruitment.read", "/app/hrms"),
        "hr_candidate": ("hrms", "hr.recruitment.read", "/app/hrms"),
        "hr_job_application": ("hrms", "hr.recruitment.read", "/app/hrms"),
        "payroll_run": ("payroll", "payroll.read", "/app/payroll"),
        "payroll_period": ("payroll", "payroll.read", "/app/payroll"),
        "payroll_compensation": ("payroll", "payroll.read", "/app/payroll"),
        "inventory_reservation": ("inventory", "inventory.read", "/app/inventory"),
        "inventory_reconciliation": ("inventory", "inventory.read", "/app/inventory"),
        "warehouse": ("warehouse", "warehouse.read", "/app/warehouse"),
        "warehouse_transfer": ("warehouse", "warehouse.read", "/app/warehouse"),
        "purchase_request": ("procurement", "procurement.read", "/app/procurement"),
        "purchase_order": ("procurement", "procurement.read", "/app/procurement"),
        "goods_receipt": ("procurement", "procurement.read", "/app/procurement"),
        "supplier_invoice": ("procurement", "procurement.read", "/app/procurement"),
        "supply_chain_shipment": ("supply_chain", "supply_chain.read", "/app/supply-chain"),
        "supply_chain_exception": ("supply_chain", "supply_chain.read", "/app/supply-chain"),
        "marketing_campaign": ("marketing", "marketing.read", "/app/marketing"),
        "marketing_attribution": ("marketing", "marketing.read", "/app/marketing"),
        "helpdesk_ticket": ("helpdesk", "helpdesk.read", "/app/helpdesk"),
    }
    entry = mapping.get(entity_type)
    if entry is None:
        if entity_type == "organization":
            return "platform", "/app/settings"
        if entity_type in {"membership", "invitation"} and "members.read" in tenant.permissions:
            return "platform", "/app/team"
        if entity_type == "role" and "roles.read" in tenant.permissions:
            return "platform", "/app/roles"
        if entity_type in {"user", "session"}:
            return "platform", "/app/audit"
        return "", None

    mod_code, req_perm, href = entry
    if mod_code == "platform":
        return ("platform", href) if req_perm in tenant.permissions else ("", None)
    if mod_code in tenant.enabled_modules and req_perm in tenant.permissions:
        return mod_code, href if entity_id else None
    return mod_code, None


def _humanize_audit_action(action: str, entity_type: str) -> str:
    labels: dict[str, str] = {
        "organization.create": "Created workspace",
        "organization.update": "Updated organization settings",
        "module.configure": "Updated module configuration",
        "member.update": "Updated team membership",
        "invitation.create": "Sent team invitation",
        "invitation.accept": "Accepted team invitation",
        "role.create": "Created custom role",
        "task.create": "Created task",
        "task.update": "Updated task",
        "task.delete": "Deleted task",
        "task.comment": "Commented on task",
        "crm.lead.create": "Created CRM lead",
        "crm.lead.update": "Updated CRM lead",
        "crm.lead.delete": "Deleted CRM lead",
        "crm.lead.convert": "Converted lead to customer",
        "crm.contact.create": "Created CRM contact",
        "crm.contact.update": "Updated CRM contact",
        "crm.contact.delete": "Deleted CRM contact",
        "crm.company.create": "Created CRM company",
        "crm.company.update": "Updated CRM company",
        "crm.company.delete": "Deleted CRM company",
        "crm.deal.create": "Created CRM deal",
        "crm.deal.update": "Updated CRM deal",
        "crm.deal.delete": "Deleted CRM deal",
        "crm.interaction.create": "Logged CRM interaction",
        "erp.product.create": "Added catalog item",
        "erp.product.update": "Updated catalog item",
        "erp.customer.create": "Created ERP customer",
        "erp.customer.update": "Updated ERP customer",
        "erp.sale.create": "Recorded ERP sale",
        "erp.sale.update": "Updated ERP sale",
        "erp.purchase.create": "Recorded ERP purchase",
        "erp.purchase.update": "Updated ERP purchase",
        "finance.transaction.create": "Recorded finance transaction",
        "finance.transaction.update": "Updated finance transaction",
        "finance.invoice.create": "Created invoice",
        "finance.invoice.update": "Updated draft invoice",
        "finance.invoice.delete": "Deleted draft invoice",
        "finance.invoice.issue": "Issued invoice",
        "finance.invoice.void": "Voided invoice",
        "finance.payment.record": "Recorded invoice payment",
        "project.create": "Created project",
        "project.update": "Updated project",
        "project.delete": "Deleted project",
        "project.member.add": "Added project member",
        "project.member.update": "Updated project member",
        "project.member.remove": "Removed project member",
        "project.milestone.create": "Created milestone",
        "project.milestone.update": "Updated milestone",
        "project.milestone.delete": "Deleted milestone",
        "task.dependency.add": "Added task dependency",
        "task.dependency.remove": "Removed task dependency",
        "auth.login": "Signed in",
        "auth.profile.update": "Updated profile",
        "auth.password.change": "Changed password",
    }
    return labels.get(action, f"{action.replace('.', ' ')} ({entity_type.replace('_', ' ')})")


async def get_dashboard_summary(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    date_from: date | None = None,
    date_to: date | None = None,
) -> DashboardSummaryRead:
    if date_from is not None and date_to is not None and date_to < date_from:
        raise ValidationError("date_to must be on or after date_from.")

    now = datetime.now(UTC)
    org_tz = safe_zoneinfo(tenant.organization_timezone)
    today = org_today(tenant.organization_timezone, now_utc=now)
    attention_items: list[DashboardAttentionItem] = []

    # 1. Tasks Summary
    tasks_summary: TaskDashboardSummary | None = None
    if "tasks" in tenant.enabled_modules and "tasks.read" in tenant.permissions:
        task_list = await list_tasks(session, tenant=tenant, view="all", limit=6, offset=0)
        my_list = await list_tasks(
            session,
            tenant=tenant,
            view="my",
            sort_by="due_at",
            sort_dir="asc",
            limit=6,
            offset=0,
        )
        overdue_list = await list_tasks(
            session,
            tenant=tenant,
            view="overdue",
            sort_by="due_at",
            sort_dir="asc",
            limit=6,
            offset=0,
        )

        task_vis = accessible_task_clause(tenant)
        caller_filters = [
            Task.organization_id == tenant.organization_id,
            Task.assignee_user_id == tenant.user_id,
        ]
        if task_vis is not None:
            caller_filters.append(task_vis)
        caller_tasks = (
            await session.execute(
                select(Task.status, Task.due_at).where(*caller_filters)
            )
        ).all()

        my_open_count = 0
        my_due_today_count = 0
        my_upcoming_count = 0
        my_overdue_count = 0
        my_blocked_count = 0
        my_completed_count = 0
        upcoming_cutoff = today + timedelta(days=7)
        for t_status, t_due in caller_tasks:
            if t_status == "completed":
                my_completed_count += 1
            elif t_status != "cancelled":
                my_open_count += 1
                if t_status == "blocked":
                    my_blocked_count += 1
                due_utc = _as_utc(t_due)
                if due_utc is not None:
                    due_local_date = due_utc.astimezone(org_tz).date()
                    if due_utc < now:
                        my_overdue_count += 1
                    elif due_local_date == today:
                        my_due_today_count += 1
                    elif today < due_local_date <= upcoming_cutoff:
                        my_upcoming_count += 1

        trend_start_day = today - timedelta(days=6)
        trend_filters = [
            Task.organization_id == tenant.organization_id,
            Task.status == "completed",
            Task.completed_at.is_not(None),
            Task.completed_at >= now - timedelta(days=8),
        ]
        if task_vis is not None:
            trend_filters.append(task_vis)
        completed_rows = (
            await session.execute(select(Task.completed_at).where(*trend_filters))
        ).scalars().all()
        trend_counts: dict[date, int] = {
            trend_start_day + timedelta(days=offset): 0 for offset in range(7)
        }
        for comp_dt in completed_rows:
            comp_utc = as_utc(comp_dt)
            if comp_utc is None:
                continue
            local_day = comp_utc.astimezone(org_tz).date()
            if local_day in trend_counts:
                trend_counts[local_day] += 1

        completion_trend = [
            TaskCompletionTrendPoint(date=day_key.isoformat(), completed=cnt)
            for day_key, cnt in trend_counts.items()
        ]

        tasks_summary = TaskDashboardSummary(
            counts=task_list.summary,
            my_open_count=my_open_count,
            my_due_today_count=my_due_today_count,
            my_upcoming_count=my_upcoming_count,
            my_overdue_count=my_overdue_count,
            my_blocked_count=my_blocked_count,
            my_completed_count=my_completed_count,
            recent_tasks=task_list.items,
            my_tasks=my_list.items,
            overdue_tasks=overdue_list.items,
            completion_trend=completion_trend,
        )

        for t in overdue_list.items[:4]:
            attention_items.append(
                DashboardAttentionItem(
                    id=f"task-{t.id}",
                    kind="crm_followup" if t.source_module == "crm" else "overdue_task",
                    severity="danger",
                    module_code="crm" if t.source_module == "crm" else "tasks",
                    title=t.title,
                    subtitle=f"{t.assignee_name or 'Unassigned'} · {t.priority} priority",
                    meta="Overdue task",
                    href=f"/app/tasks/{t.id}",
                    due_at=t.due_at.isoformat() if t.due_at else None,
                )
            )

    # 2. ERP Summary
    erp_summary = None
    if "erp_core" in tenant.enabled_modules and "erp_core.read" in tenant.permissions:
        erp_summary = await get_erp_summary(
            session, tenant=tenant, date_from=date_from, date_to=date_to
        )

    # 3. CRM Summary + Highlights
    crm_summary = None
    crm_highlights: CRMDashboardHighlights | None = None
    if "crm" in tenant.enabled_modules and "crm.read" in tenant.permissions:
        crm_summary = await get_crm_analytics(
            session, tenant=tenant, date_from=date_from, date_to=date_to
        )
        leads_rows, _ = await list_leads(session, tenant=tenant, limit=5, offset=0)
        deals_rows, _ = await list_deals(session, tenant=tenant, limit=5, offset=0)
        inter_rows = (
            await session.execute(
                select(CRMInteraction)
                .where(CRMInteraction.organization_id == tenant.organization_id)
                .options(selectinload(CRMInteraction.actor))
                .order_by(CRMInteraction.occurred_at.desc())
                .limit(5)
            )
        ).scalars().all()

        followups_due_count = 0
        soon_cutoff = now + timedelta(days=3)
        lead_followups = (
            await session.execute(
                select(CRMLead).where(
                    CRMLead.organization_id == tenant.organization_id,
                    CRMLead.is_archived.is_(False),
                    CRMLead.status.notin_(("converted", "disqualified")),
                    CRMLead.next_follow_up_at.is_not(None),
                    CRMLead.next_follow_up_at <= soon_cutoff,
                )
                .order_by(CRMLead.next_follow_up_at.asc())
                .limit(6)
            )
        ).scalars().all()
        for lf in lead_followups:
            lf_due = _as_utc(lf.next_follow_up_at)
            if lf_due is not None:
                followups_due_count += 1
                attention_items.append(
                    DashboardAttentionItem(
                        id=f"crm-lead-fu-{lf.id}",
                        kind="crm_followup",
                        severity="danger" if lf_due < now else "warning",
                        module_code="crm",
                        title=f"Follow up: {lf.full_name}",
                        subtitle=lf.company_name or lf.source,
                        meta="Overdue lead" if lf_due < now else f"Due {lf_due.date().isoformat()}",
                        href=f"/app/crm/leads/{lf.id}",
                        due_at=lf_due.isoformat(),
                    )
                )

        if "tasks" in tenant.enabled_modules and "tasks.read" in tenant.permissions:
            crm_task_stmt = select(Task).where(
                Task.organization_id == tenant.organization_id,
                Task.source_module == "crm",
                Task.status.notin_(("completed", "cancelled")),
                Task.due_at.is_not(None),
            )
            task_clause = accessible_task_clause(tenant)
            if task_clause is not None:
                crm_task_stmt = crm_task_stmt.where(task_clause)
            crm_open_tasks = (
                await session.execute(
                    crm_task_stmt
                    .options(selectinload(Task.assignee))
                    .order_by(Task.due_at.asc())
                    .limit(10)
                )
            ).scalars().all()
            for ct in crm_open_tasks:
                ct_due = _as_utc(ct.due_at)
                if ct_due is not None and ct_due <= soon_cutoff:
                    followups_due_count += 1
                    if ct_due >= now:
                        attention_items.append(
                            DashboardAttentionItem(
                                id=f"crm-fu-{ct.id}",
                                kind="crm_followup",
                                severity="warning",
                                module_code="crm",
                                title=ct.title,
                                subtitle=ct.assignee.full_name if ct.assignee else "CRM follow-up",
                                meta=f"Due {ct_due.date().isoformat()}",
                                href=f"/app/tasks/{ct.id}",
                                due_at=ct_due.isoformat(),
                            )
                        )

        crm_highlights = CRMDashboardHighlights(
            followups_due_count=followups_due_count,
            recent_leads=leads_rows,
            recent_deals=deals_rows,
            recent_interactions=[
                CRMInteractionRead(
                    id=ir.id,
                    entity_type=ir.entity_type,
                    entity_id=ir.entity_id,
                    interaction_type=ir.interaction_type,
                    subject=ir.subject,
                    body=ir.body,
                    actor_user_id=ir.actor_user_id,
                    actor_name=ir.actor.full_name if ir.actor else "System",
                    occurred_at=ir.occurred_at,
                )
                for ir in inter_rows
            ],
        )

    # 4. Finance Summary + Highlights
    finance_summary = None
    finance_highlights: FinanceDashboardHighlights | None = None
    if "finance" in tenant.enabled_modules and "finance.read" in tenant.permissions:
        finance_summary = await get_finance_summary(
            session, tenant=tenant, date_from=date_from, date_to=date_to
        )
        recent_txs, _ = await list_transactions(
            session,
            tenant=tenant,
            date_from=date_from,
            date_to=date_to,
            limit=5,
            offset=0,
        )
        all_invs, _ = await list_invoices(session, tenant=tenant, limit=500, offset=0)
        outstanding_invs = sorted(
            [
                inv
                for inv in all_invs
                if inv.status in {"issued", "partially_paid"}
                and Decimal(str(inv.balance_due)) > Decimal("0.00")
            ],
            key=lambda i: i.due_date,
        )[:6]
        finance_highlights = FinanceDashboardHighlights(
            recent_transactions=recent_txs,
            outstanding_invoices=outstanding_invs,
        )

        for inv in outstanding_invs[:4]:
            attention_items.append(
                DashboardAttentionItem(
                    id=f"inv-{inv.id}",
                    kind="overdue_invoice" if inv.is_overdue else "unpaid_invoice",
                    severity="danger" if inv.is_overdue else "warning",
                    module_code="finance",
                    title=f"{inv.invoice_number} · {inv.customer_name}",
                    subtitle=f"Due {inv.due_date.isoformat()}",
                    meta=f"{inv.currency} {inv.balance_due}",
                    href=f"/app/finance/invoices/{inv.id}",
                    due_at=inv.due_date.isoformat(),
                )
            )

    # 5. Projects Summary (object-level RBAC enforced via list_projects)
    projects_summary: ProjectDashboardSummary | None = None
    accessible_project_ids: list[uuid.UUID] = []
    if "projects" in tenant.enabled_modules and "projects.read" in tenant.permissions:
        projects_list, total_projects = await list_projects(
            session, tenant=tenant, limit=500, offset=0
        )
        accessible_project_ids = [p.id for p in projects_list]
        planned_projects = sum(1 for p in projects_list if p.status == "planned")
        active_projects = sum(1 for p in projects_list if p.status == "active")
        on_hold_projects = sum(1 for p in projects_list if p.status == "on_hold")
        completed_projects = sum(1 for p in projects_list if p.status == "completed")
        cancelled_projects = sum(1 for p in projects_list if p.status == "cancelled")
        delayed_projects = [p for p in projects_list if p.is_delayed]
        overdue_tasks_count = sum(p.overdue_tasks for p in projects_list)
        overdue_milestones_count = sum(p.overdue_milestones for p in projects_list)
        avg_progress = (
            round(sum(p.progress_percent for p in projects_list) / len(projects_list))
            if projects_list
            else 0
        )

        project_lookup = {p.id: p for p in projects_list}
        upcoming_milestones: list[DashboardMilestoneItem] = []
        if accessible_project_ids:
            ms_rows = (
                await session.execute(
                    select(ProjectMilestone)
                    .where(
                        ProjectMilestone.organization_id == tenant.organization_id,
                        ProjectMilestone.project_id.in_(accessible_project_ids),
                        ProjectMilestone.status == "open",
                    )
                    .order_by(ProjectMilestone.due_date.asc(), ProjectMilestone.created_at.asc())
                    .limit(6)
                )
            ).scalars().all()
            for ms in ms_rows:
                proj = project_lookup.get(ms.project_id)
                if proj is None:
                    continue
                upcoming_milestones.append(
                    DashboardMilestoneItem(
                        id=ms.id,
                        project_id=ms.project_id,
                        project_code=proj.code,
                        project_name=proj.name,
                        title=ms.title,
                        due_date=ms.due_date,
                        status=ms.status,
                    )
                )
                if ms.due_date is not None and ms.due_date <= today + timedelta(days=14):
                    attention_items.append(
                        DashboardAttentionItem(
                            id=f"ms-{ms.id}",
                            kind="upcoming_milestone",
                            severity="danger" if ms.due_date < today else "info",
                            module_code="projects",
                            title=f"{ms.title} ({proj.code})",
                            subtitle=proj.name,
                            meta=f"Due {ms.due_date.isoformat()}",
                            href=f"/app/projects/{proj.id}",
                            due_at=ms.due_date.isoformat(),
                        )
                    )

        for dp in delayed_projects[:3]:
            attention_items.append(
                DashboardAttentionItem(
                    id=f"proj-{dp.id}",
                    kind="delayed_project",
                    severity="warning",
                    module_code="projects",
                    title=f"{dp.code} — {dp.name}",
                    subtitle=f"{dp.progress_percent}% progress · {dp.overdue_tasks} overdue tasks",
                    meta="Delayed",
                    href=f"/app/projects/{dp.id}",
                    due_at=dp.target_end_date.isoformat() if dp.target_end_date else None,
                )
            )

        projects_summary = ProjectDashboardSummary(
            total_projects=total_projects,
            planned_projects=planned_projects,
            active_projects=active_projects,
            on_hold_projects=on_hold_projects,
            completed_projects=completed_projects,
            cancelled_projects=cancelled_projects,
            delayed_projects_count=len(delayed_projects),
            overdue_tasks_count=overdue_tasks_count,
            overdue_milestones_count=overdue_milestones_count,
            average_progress_percent=avg_progress,
            recent_projects=projects_list[:5],
            upcoming_milestones=upcoming_milestones,
        )

    # Sort attention items deterministically: danger > warning > info
    severity_rank = {"danger": 0, "warning": 1, "info": 2}
    attention_items.sort(
        key=lambda item: (severity_rank.get(item.severity, 3), item.due_at or "9999-12-31")
    )

    # 6. Permission-Safe Business Activity Feed
    recent_activity: list[DashboardActivityItem] = []
    if "audit.read" in tenant.permissions:
        audit_rows = (
            await session.execute(
                select(AuditEvent)
                .where(AuditEvent.organization_id == tenant.organization_id)
                .order_by(AuditEvent.created_at.desc())
                .limit(15)
            )
        ).scalars().all()

        actor_ids = list({ev.actor_user_id for ev in audit_rows if ev.actor_user_id is not None})
        actor_names: dict[uuid.UUID, str] = {}
        if actor_ids:
            user_rows = (
                await session.execute(
                    select(User.id, User.full_name).where(User.id.in_(actor_ids))
                )
            ).all()
            actor_names = {uid: fname for uid, fname in user_rows}

        accessible_project_set = {str(pid) for pid in accessible_project_ids}
        accessible_task_ids_set: set[str] = set()
        if "tasks" in tenant.enabled_modules and "tasks.read" in tenant.permissions:
            vis_task_stmt = select(Task.id).where(
                Task.organization_id == tenant.organization_id
            )
            vis_clause = accessible_task_clause(tenant)
            if vis_clause is not None:
                vis_task_stmt = vis_task_stmt.where(vis_clause)
            vis_tids = (await session.execute(vis_task_stmt)).scalars().all()
            accessible_task_ids_set = {str(tid) for tid in vis_tids}

        for ev in audit_rows:
            mod_code, href = _safe_entity_href(
                entity_type=ev.entity_type,
                entity_id=ev.entity_id,
                tenant=tenant,
            )
            if mod_code == "":
                continue
            # Do not expose module records if caller lacks that module's read permission
            req_read_perm = "ai.use" if mod_code == "ai_assistant" else f"{mod_code}.read"
            if mod_code != "platform" and (
                mod_code not in tenant.enabled_modules or req_read_perm not in tenant.permissions
            ):
                continue
            if (
                ev.entity_type in {"project", "project_milestone"}
                and ev.entity_id
                and ev.entity_id not in accessible_project_set
                and "projects.manage" not in tenant.permissions
            ):
                continue
            if (
                ev.entity_type in {"task", "task_dependency"}
                and ev.entity_id
                and ev.entity_id not in accessible_task_ids_set
            ):
                continue
            label_meta = (
                ev.metadata_json.get("title")
                or ev.metadata_json.get("invoice_number")
                or ev.metadata_json.get("name")
                or ev.entity_type.replace("_", " ")
            )
            recent_activity.append(
                DashboardActivityItem(
                    id=str(ev.id),
                    event=_humanize_audit_action(ev.action, ev.entity_type),
                    entity_type=ev.entity_type,
                    entity_label=str(label_meta),
                    actor_name=(
                        actor_names.get(ev.actor_user_id, "Team member")
                        if ev.actor_user_id
                        else "System"
                    ),
                    outcome=ev.outcome,
                    module_code=mod_code,
                    href=href,
                    created_at=ev.created_at,
                )
            )
            if len(recent_activity) >= 10:
                break
    else:
        # Aggregate operational activity strictly from permitted modules
        collected: list[DashboardActivityItem] = []
        if "tasks" in tenant.enabled_modules and "tasks.read" in tenant.permissions:
            task_act_filters = [TaskActivity.organization_id == tenant.organization_id]
            task_vis_act = accessible_task_clause(tenant)
            if task_vis_act is not None:
                visible_task_ids = select(Task.id).where(
                    Task.organization_id == tenant.organization_id,
                    task_vis_act,
                )
                task_act_filters.append(TaskActivity.task_id.in_(visible_task_ids))
            task_acts = (
                await session.execute(
                    select(TaskActivity)
                    .where(*task_act_filters)
                    .options(selectinload(TaskActivity.actor))
                    .order_by(TaskActivity.created_at.desc())
                    .limit(6)
                )
            ).scalars().all()
            for ta in task_acts:
                collected.append(
                    DashboardActivityItem(
                        id=f"ta-{ta.id}",
                        event=ta.summary,
                        entity_type="task",
                        entity_label=ta.event_type.replace("_", " "),
                        actor_name=ta.actor.full_name if ta.actor else "System",
                        outcome="success",
                        module_code="tasks",
                        href=f"/app/tasks/{ta.task_id}",
                        created_at=ta.created_at,
                    )
                )

        if (
            "projects" in tenant.enabled_modules
            and "projects.read" in tenant.permissions
            and accessible_project_ids
        ):
            proj_acts = (
                await session.execute(
                    select(ProjectActivity)
                    .where(
                        ProjectActivity.organization_id == tenant.organization_id,
                        ProjectActivity.project_id.in_(accessible_project_ids),
                    )
                    .options(selectinload(ProjectActivity.actor))
                    .order_by(ProjectActivity.created_at.desc())
                    .limit(6)
                )
            ).scalars().all()
            for pa in proj_acts:
                collected.append(
                    DashboardActivityItem(
                        id=f"pa-{pa.id}",
                        event=pa.summary,
                        entity_type="project",
                        entity_label=pa.event_type.replace("_", " "),
                        actor_name=pa.actor.full_name if pa.actor else "System",
                        outcome="success",
                        module_code="projects",
                        href=f"/app/projects/{pa.project_id}",
                        created_at=pa.created_at,
                    )
                )

        if "crm" in tenant.enabled_modules and "crm.read" in tenant.permissions:
            crm_acts = (
                await session.execute(
                    select(CRMInteraction)
                    .where(CRMInteraction.organization_id == tenant.organization_id)
                    .options(selectinload(CRMInteraction.actor))
                    .order_by(CRMInteraction.occurred_at.desc())
                    .limit(5)
                )
            ).scalars().all()
            for ca in crm_acts:
                href = (
                    f"/app/crm/leads/{ca.entity_id}"
                    if ca.entity_type == "lead"
                    else f"/app/crm/deals/{ca.entity_id}"
                    if ca.entity_type == "deal"
                    else "/app/crm"
                )
                collected.append(
                    DashboardActivityItem(
                        id=f"ca-{ca.id}",
                        event=ca.subject,
                        entity_type=ca.entity_type,
                        entity_label=ca.interaction_type,
                        actor_name=ca.actor.full_name if ca.actor else "System",
                        outcome="success",
                        module_code="crm",
                        href=href,
                        created_at=ca.occurred_at,
                    )
                )

        collected.sort(key=lambda x: _as_utc(x.created_at) or now, reverse=True)
        recent_activity = collected[:10]

    return DashboardSummaryRead(
        organization_id=tenant.organization_id,
        date_from=date_from,
        date_to=date_to,
        tasks=tasks_summary,
        erp=erp_summary,
        crm=crm_summary,
        crm_highlights=crm_highlights,
        finance=finance_summary,
        finance_highlights=finance_highlights,
        projects=projects_summary,
        attention_items=attention_items[:10],
        recent_activity=recent_activity,
    )
