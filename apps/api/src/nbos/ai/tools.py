"""Controlled read-only business data retrieval tools for the AI Business Assistant.

Security rules:
- Every tool checks module enablement AND caller RBAC permissions server-side.
- Tenant context is always derived from authenticated session, never LLM arguments.
- Reuse Phase 2 business services cleanly without duplicating business logic or math.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from nbos.db.repository import TenantContext
from nbos.schemas.ai import AICitationRead, AIToolCallSummary
from nbos.services.bi_service import get_bi_executive_report
from nbos.services.crm_service import get_crm_analytics, list_deals, list_leads
from nbos.services.dashboard_service import get_dashboard_summary
from nbos.services.erp_service import get_erp_summary, list_customers, list_products, list_sales
from nbos.services.finance_service import (
    get_finance_summary,
    get_receivables_report,
    list_invoices,
    list_transactions,
)
from nbos.services.hrms_service import get_hrms_summary
from nbos.services.inventory_service import get_inventory_summary
from nbos.services.marketing_helpdesk_service import get_helpdesk_summary, get_marketing_summary
from nbos.services.procurement_service import get_supply_chain_overview, list_supplier_profiles
from nbos.services.project_service import get_project_overview, list_projects
from nbos.services.task_service import list_tasks


@dataclass(frozen=True)
class ToolExecutionBundle:
    context_sections: list[str]
    citations: list[AICitationRead]
    tool_calls: list[AIToolCallSummary]
    restricted_notes: list[str]


def select_relevant_domains(question: str) -> set[str]:
    q = question.lower()
    domains: set[str] = set()
    if any(w in q for w in ("lead", "deal", "pipeline", "crm", "prospect", "sales funnel")):
        domains.add("crm")
    if any(
        w in q
        for w in (
            "invoice",
            "payment",
            "expense",
            "revenue",
            "income",
            "finance",
            "unpaid",
            "overdue",
            "cash",
            "balance",
            "quarter",
            "budget",
        )
    ):
        domains.add("finance")
    if any(w in q for w in ("task", "overdue", "todo", "assign", "follow-up", "follow up")):
        domains.add("tasks")
    if any(w in q for w in ("project", "milestone", "behind", "deadline", "delivery")):
        domains.add("projects")
    if any(
        w in q for w in ("product", "sku", "vendor", "customer", "stock", "erp", "purchase", "sale")
    ):
        domains.add("erp")
    if any(
        w in q
        for w in ("summary", "overview", "business", "kpi", "performance", "health", "this month")
    ):
        domains.add("dashboard")
    if any(w in q for w in ("employee", "hr", "hrms", "attendance", "leave", "recruit", "hiring")):
        domains.add("hrms")
    if any(w in q for w in ("inventory", "warehouse", "reorder", "damaged", "reserved", "stock")):
        domains.add("inventory")
    if any(
        w in q
        for w in ("procurement", "supplier", "vendor", "po", "purchase order", "supply chain")
    ):
        domains.add("procurement")
    if any(w in q for w in ("campaign", "marketing", "attribution", "segment")):
        domains.add("marketing")
    if any(w in q for w in ("ticket", "helpdesk", "support", "sla", "escalat")):
        domains.add("helpdesk")
    if any(w in q for w in ("executive", "bi ", "analytics", "report")):
        domains.add("bi")
    if not domains:
        domains.add("dashboard")
    return domains


def _parse_optional_date(raw: str | None) -> date | None:
    if not raw or not raw.strip():
        return None
    try:
        return date.fromisoformat(raw.strip()[:10])
    except ValueError:
        return None


async def gather_authorized_business_context(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    question: str,
    allowed_domains: set[str] | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
) -> ToolExecutionBundle:
    domains = select_relevant_domains(question)
    if allowed_domains is not None:
        filtered = domains & allowed_domains
        domains = filtered or set(allowed_domains)
    d_from = _parse_optional_date(date_from)
    d_to = _parse_optional_date(date_to)
    date_banner = (
        f"Active Date Scope: {d_from.isoformat() if d_from else 'open'} to "
        f"{d_to.isoformat() if d_to else 'open'}"
        if (d_from or d_to)
        else ""
    )
    sections: list[str] = []
    if date_banner:
        sections.append(f"[filters]\n{date_banner}")
    citations: list[AICitationRead] = []
    calls: list[AIToolCallSummary] = []
    restricted: list[str] = []

    def _has_access(module_code: str, perm: str) -> bool:
        if module_code not in tenant.enabled_modules:
            restricted.append(f"Module '{module_code}' is disabled for this organization.")
            return False
        if perm not in tenant.permissions:
            restricted.append(f"Access denied to {module_code} data (missing '{perm}' permission).")
            return False
        return True

    if "dashboard" in domains:
        dash = await get_dashboard_summary(session, tenant=tenant)
        calls.append(
            AIToolCallSummary(
                tool_name="get_workspace_overview",
                status="ok",
                summary="Retrieved authorized cross-module dashboard metrics",
                record_count=1,
            )
        )
        sections.append(f"[dashboard_summary]\n{dash.model_dump_json(indent=2)}")

    if "crm" in domains:
        if _has_access("crm", "crm.read"):
            analytics = await get_crm_analytics(session, tenant=tenant)
            leads, total_leads = await list_leads(session, tenant=tenant, limit=12, offset=0)
            deals, total_deals = await list_deals(session, tenant=tenant, limit=12, offset=0)
            calls.append(
                AIToolCallSummary(
                    tool_name="get_crm_intelligence",
                    status="ok",
                    summary=f"Retrieved {total_leads} leads and {total_deals} deals",
                    record_count=len(leads) + len(deals),
                )
            )
            lead_lines = [
                {
                    "id": str(ld.id),
                    "full_name": ld.full_name,
                    "company": ld.company_name,
                    "status": ld.status,
                    "owner": ld.owner_name,
                }
                for ld in leads
            ]
            deal_lines = [
                {
                    "id": str(dl.id),
                    "title": dl.title,
                    "stage": dl.stage_name,
                    "status": dl.status,
                    "value": str(dl.value_amount),
                    "currency": dl.currency,
                    "expected_close_date": str(dl.expected_close_date or ""),
                }
                for dl in deals
            ]
            sections.append(
                "[crm]\n"
                f"Analytics: {analytics.model_dump_json()}\n"
                f"Leads (top {len(lead_lines)} of {total_leads}): {lead_lines}\n"
                f"Deals (top {len(deal_lines)} of {total_deals}): {deal_lines}"
            )
            for dl in deals[:5]:
                citations.append(
                    AICitationRead(
                        source_type="business_module",
                        source_id=str(dl.id),
                        title=f"CRM Deal: {dl.title}",
                        module_or_collection="crm",
                        section=dl.stage_name,
                        excerpt=f"Status: {dl.status} · Value: {dl.currency} {dl.value_amount}",
                    )
                )
            for ld in leads[:3]:
                citations.append(
                    AICitationRead(
                        source_type="business_module",
                        source_id=str(ld.id),
                        title=f"CRM Lead: {ld.full_name}",
                        module_or_collection="crm",
                        section=ld.status,
                        excerpt=ld.company_name or ld.source,
                    )
                )
        else:
            calls.append(
                AIToolCallSummary(
                    tool_name="get_crm_intelligence",
                    status="denied",
                    summary="CRM disabled or missing crm.read permission",
                )
            )

    if "finance" in domains:
        if _has_access("finance", "finance.read"):
            fin = await get_finance_summary(session, tenant=tenant)
            receivables = await get_receivables_report(session, tenant=tenant)
            invs, total_invs = await list_invoices(session, tenant=tenant, limit=15, offset=0)
            txs, total_txs = await list_transactions(session, tenant=tenant, limit=15, offset=0)
            calls.append(
                AIToolCallSummary(
                    tool_name="get_finance_intelligence",
                    status="ok",
                    summary=(
                        f"Retrieved {total_invs} invoices, AR aging, and {total_txs} transactions"
                    ),
                    record_count=len(invs) + len(txs),
                )
            )
            inv_rows = [
                {
                    "id": str(i.id),
                    "invoice_number": i.invoice_number,
                    "customer": i.customer_name,
                    "status": i.status,
                    "is_overdue": i.is_overdue,
                    "total_amount": str(i.total_amount),
                    "balance_due": str(i.balance_due),
                    "due_date": str(i.due_date),
                }
                for i in invs
            ]
            tx_rows = [
                {
                    "id": str(t.id),
                    "kind": t.kind,
                    "category": t.category_name,
                    "amount": str(t.amount),
                    "date": str(t.transaction_date),
                    "description": t.description,
                }
                for t in txs
            ]
            sections.append(
                "[finance]\n"
                f"ServerSummary: {fin.model_dump_json()}\n"
                f"ReceivablesAging: {receivables.model_dump_json()}\n"
                f"Invoices (showing {len(inv_rows)} of {total_invs}): {inv_rows}\n"
                f"Transactions (showing {len(tx_rows)} of {total_txs}): {tx_rows}"
            )
            for inv in invs[:5]:
                citations.append(
                    AICitationRead(
                        source_type="business_module",
                        source_id=str(inv.id),
                        title=f"Invoice {inv.invoice_number} ({inv.customer_name})",
                        module_or_collection="finance",
                        section=inv.status,
                        excerpt=(
                            f"Total {inv.currency} {inv.total_amount} · Balance {inv.balance_due}"
                        ),
                    )
                )
        else:
            calls.append(
                AIToolCallSummary(
                    tool_name="get_finance_intelligence",
                    status="denied",
                    summary="Finance disabled or missing finance.read permission",
                )
            )

    if "erp" in domains:
        if _has_access("erp_core", "erp_core.read"):
            erp_sum = await get_erp_summary(session, tenant=tenant)
            prods, _ = await list_products(session, tenant=tenant, limit=10, offset=0)
            custs, _ = await list_customers(session, tenant=tenant, limit=10, offset=0)
            sales, total_sales = await list_sales(session, tenant=tenant, limit=10, offset=0)
            calls.append(
                AIToolCallSummary(
                    tool_name="get_erp_operations",
                    status="ok",
                    summary=f"Retrieved ERP summary and {total_sales} sales records",
                    record_count=len(prods) + len(custs) + len(sales),
                )
            )
            prod_items = [
                {
                    "sku": p.sku,
                    "name": p.name,
                    "price": str(p.unit_price),
                    "stock": str(p.stock_quantity),
                }
                for p in prods
            ]
            cust_items = [{"id": str(c.id), "name": c.name, "code": c.customer_code} for c in custs]
            sale_items = [
                {
                    "ref": s.reference_number,
                    "customer": s.customer_name,
                    "total": str(s.total_amount),
                    "date": str(s.sale_date),
                }
                for s in sales
            ]
            sections.append(
                "[erp_core]\n"
                f"Summary: {erp_sum.model_dump_json()}\n"
                f"Products: {prod_items}\n"
                f"Customers: {cust_items}\n"
                f"RecentSales: {sale_items}"
            )
        else:
            calls.append(
                AIToolCallSummary(
                    tool_name="get_erp_operations",
                    status="denied",
                    summary="ERP Core disabled or missing erp_core.read permission",
                )
            )

    if "tasks" in domains:
        if _has_access("tasks", "tasks.read"):
            all_tasks = await list_tasks(session, tenant=tenant, view="all", limit=15, offset=0)
            overdue_tasks = await list_tasks(
                session, tenant=tenant, view="overdue", limit=15, offset=0
            )
            blocked_tasks = await list_tasks(
                session, tenant=tenant, status="blocked", limit=10, offset=0
            )
            calls.append(
                AIToolCallSummary(
                    tool_name="get_tasks_intelligence",
                    status="ok",
                    summary=(
                        f"Retrieved {all_tasks.total} tasks "
                        f"({overdue_tasks.summary.overdue} overdue, "
                        f"{len(blocked_tasks.items)} blocked)"
                    ),
                    record_count=len(all_tasks.items),
                )
            )
            task_rows: list[dict[str, Any]] = [
                {
                    "id": str(t.id),
                    "title": t.title,
                    "status": t.status,
                    "priority": t.priority,
                    "assignee": t.assignee_name,
                    "due_at": t.due_at.isoformat() if t.due_at else None,
                    "is_overdue": t.is_overdue,
                    "source_module": t.source_module,
                }
                for t in all_tasks.items
            ]
            sections.append(
                "[tasks]\n"
                f"Counts: {all_tasks.summary.model_dump_json()}\n"
                f"BlockedCount: {blocked_tasks.total}\n"
                f"Tasks: {task_rows}"
            )
            for t in (overdue_tasks.items or all_tasks.items)[:4]:
                citations.append(
                    AICitationRead(
                        source_type="business_module",
                        source_id=str(t.id),
                        title=f"Task: {t.title}",
                        module_or_collection="tasks",
                        section=t.status,
                        excerpt=(
                            f"Priority {t.priority}"
                            f"{' (Overdue)' if t.is_overdue else ''}"
                            f"{f' · {t.assignee_name}' if t.assignee_name else ''}"
                        ),
                    )
                )
        else:
            calls.append(
                AIToolCallSummary(
                    tool_name="get_tasks_intelligence",
                    status="denied",
                    summary="Tasks disabled or missing tasks.read permission",
                )
            )

    if "projects" in domains:
        if _has_access("projects", "projects.read"):
            overview = await get_project_overview(
                session, tenant=tenant, date_from=d_from, date_to=d_to
            )
            projs, total_projs = await list_projects(session, tenant=tenant, limit=15, offset=0)
            calls.append(
                AIToolCallSummary(
                    tool_name="get_projects_intelligence",
                    status="ok",
                    summary=f"Retrieved {total_projs} accessible projects and overview metrics",
                    record_count=len(projs),
                )
            )
            proj_rows = [
                {
                    "id": str(p.id),
                    "code": p.code,
                    "name": p.name,
                    "status": p.status,
                    "priority": p.priority,
                    "progress_percent": p.progress_percent,
                    "overdue_tasks": p.overdue_tasks,
                    "target_end_date": str(p.target_end_date or ""),
                }
                for p in projs
            ]
            sections.append(
                f"[projects]\n"
                f"Overview: {overview.model_dump_json()}\n"
                f"Projects ({total_projs}): {proj_rows}"
            )
            for p in projs[:4]:
                citations.append(
                    AICitationRead(
                        source_type="business_module",
                        source_id=str(p.id),
                        title=f"Project {p.code}: {p.name}",
                        module_or_collection="projects",
                        section=p.status,
                        excerpt=f"Progress {p.progress_percent}% · {p.overdue_tasks} overdue tasks",
                    )
                )
        else:
            calls.append(
                AIToolCallSummary(
                    tool_name="get_projects_intelligence",
                    status="denied",
                    summary="Projects disabled or missing projects.read permission",
                )
            )

    # V2 Read-Only Domains (strictly non-sensitive; NEVER includes payroll or HR PII!)
    if "hrms" in domains and _has_access("hrms", "hr.employees.read"):
        hs = await get_hrms_summary(session, tenant=tenant)
        calls.append(
            AIToolCallSummary(
                tool_name="get_hrms_summary",
                status="ok",
                summary="Retrieved non-sensitive HRMS headcount, attendance, and leave counts",
                record_count=hs.total_employees,
            )
        )
        sections.append(f"[hrms_non_sensitive]\n{hs.model_dump_json()}")

    if "inventory" in domains and _has_access("inventory", "inventory.read"):
        ins = await get_inventory_summary(session, tenant=tenant)
        calls.append(
            AIToolCallSummary(
                tool_name="get_inventory_insights",
                status="ok",
                summary="Retrieved live inventory stock health and low-stock count",
                record_count=ins.tracked_skus,
            )
        )
        sections.append(f"[inventory]\n{ins.model_dump_json()}")

    if "procurement" in domains and _has_access("procurement", "procurement.read"):
        sups = await list_supplier_profiles(session, tenant=tenant)
        sc = (
            await get_supply_chain_overview(session, tenant=tenant)
            if _has_access("supply_chain", "supply_chain.read")
            else None
        )
        calls.append(
            AIToolCallSummary(
                tool_name="get_procurement_summary",
                status="ok",
                summary=f"Retrieved {len(sups)} supplier performance records from live DB",
                record_count=len(sups),
            )
        )
        risk_suppliers = [
            {
                "vendor_code": s.vendor_code,
                "vendor_name": s.vendor_name,
                "delayed_pos": s.delayed_purchase_orders,
                "returns": s.return_count,
                "total_spend": str(s.total_spend),
            }
            for s in sups
        ]
        sections.append(
            f"[procurement_and_suppliers]\nSuppliers: {risk_suppliers}\n"
            + (f"Supply Chain: {sc.model_dump_json()}" if sc else "")
        )

    if "marketing" in domains and _has_access("marketing", "marketing.read"):
        ms = await get_marketing_summary(session, tenant=tenant)
        calls.append(
            AIToolCallSummary(
                tool_name="get_marketing_summary",
                status="ok",
                summary="Retrieved live campaign budgets, expenses, and CRM attribution",
                record_count=ms.total_campaigns,
            )
        )
        sections.append(f"[marketing]\n{ms.model_dump_json()}")

    if "helpdesk" in domains and _has_access("helpdesk", "helpdesk.read"):
        hds = await get_helpdesk_summary(session, tenant=tenant)
        calls.append(
            AIToolCallSummary(
                tool_name="get_helpdesk_summary",
                status="ok",
                summary="Retrieved ticket counts and resolution metrics (internal notes excluded)",
                record_count=hds.total_tickets,
            )
        )
        sections.append(f"[helpdesk]\n{hds.model_dump_json()}")

    if "bi" in domains and _has_access("bi", "bi.read"):
        bi_report = await get_bi_executive_report(session, tenant=tenant)
        # Never inject payroll summary into general AI assistant context!
        bi_safe = {k: v for k, v in bi_report.items() if k != "payroll"}
        calls.append(
            AIToolCallSummary(
                tool_name="get_bi_executive_summary",
                status="ok",
                summary="Retrieved permission-aware cross-module BI metrics (payroll excluded)",
            )
        )
        sections.append(f"[bi_executive]\n{bi_safe}")

    return ToolExecutionBundle(
        context_sections=sections,
        citations=citations,
        tool_calls=calls,
        restricted_notes=restricted,
    )
