"""Versioned v1 API router aggregator."""

from __future__ import annotations

from fastapi import APIRouter

from nbos.api.v1 import (
    ai,
    audit,
    auth,
    bi,
    crm,
    dashboard,
    erp,
    finance,
    health,
    helpdesk,
    hrms,
    integrations,
    inventory,
    marketing,
    members,
    modules,
    notifications,
    organizations,
    payroll,
    procurement,
    projects,
    records,
    roles,
    search,
    supply_chain,
    tasks,
    warehouse,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(organizations.router)
api_router.include_router(modules.router)
api_router.include_router(members.router)
api_router.include_router(roles.router)
api_router.include_router(audit.router)
api_router.include_router(notifications.router)
api_router.include_router(records.router)
api_router.include_router(integrations.router)
api_router.include_router(ai.router)
api_router.include_router(tasks.router)
api_router.include_router(erp.router)
api_router.include_router(crm.router)
api_router.include_router(dashboard.router)
api_router.include_router(finance.router)
api_router.include_router(projects.router)
api_router.include_router(search.router)
api_router.include_router(hrms.router)
api_router.include_router(payroll.router)
api_router.include_router(inventory.router)
api_router.include_router(warehouse.router)
api_router.include_router(procurement.router)
api_router.include_router(supply_chain.router)
api_router.include_router(marketing.router)
api_router.include_router(helpdesk.router)
api_router.include_router(bi.router)
