"""Per-tenant module enablement service with dependency verification."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.core.errors import ConflictError, NotFoundError
from nbos.db.models import OrganizationModule
from nbos.db.repository import TenantContext
from nbos.domain.modules import (
    MODULE_CATALOG,
    MODULES_BY_CODE,
    find_enabled_dependents,
    find_missing_prerequisites,
)
from nbos.schemas.platform import ModuleConfigureRequest, ModuleRead
from nbos.services.audit_service import record_audit_event


async def list_organization_modules(
    session: AsyncSession, *, tenant: TenantContext
) -> list[ModuleRead]:
    rows = (
        await session.execute(
            select(OrganizationModule).where(
                OrganizationModule.organization_id == tenant.organization_id
            )
        )
    ).scalars().all()
    by_code = {row.module_code: row for row in rows}

    items: list[ModuleRead] = []
    for spec in MODULE_CATALOG:
        cfg = by_code.get(spec.code)
        items.append(
            ModuleRead(
                code=spec.code,
                name=spec.name,
                summary=spec.summary,
                depends_on=list(spec.depends_on),
                enabled=bool(cfg.enabled) if cfg is not None else False,
                status_label=spec.status_label,
                sort_order=spec.sort_order,
                config_json=dict(cfg.config_json) if cfg is not None else {},
            )
        )
    return items


async def configure_module(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    module_code: str,
    payload: ModuleConfigureRequest,
    ip_address: str,
) -> ModuleRead:
    spec = MODULES_BY_CODE.get(module_code)
    if spec is None:
        raise NotFoundError(f"Module '{module_code}' does not exist.")

    rows = (
        await session.execute(
            select(OrganizationModule).where(
                OrganizationModule.organization_id == tenant.organization_id
            )
        )
    ).scalars().all()
    by_code = {r.module_code: r for r in rows}
    currently_enabled = {r.module_code for r in rows if r.enabled}

    if payload.enabled:
        missing = find_missing_prerequisites(
            module_code=module_code,
            currently_enabled=currently_enabled,
        )
        if missing:
            raise ConflictError(
                f"Cannot enable '{spec.name}' before enabling prerequisite module(s): "
                f"{', '.join(missing)}.",
                details={"missing_prerequisites": missing},
            )
    else:
        dependents = find_enabled_dependents(
            module_code=module_code,
            currently_enabled=currently_enabled,
        )
        if dependents:
            raise ConflictError(
                f"Cannot disable '{spec.name}' while dependent module(s) remain enabled: "
                f"{', '.join(dependents)}.",
                details={"enabled_dependents": dependents},
            )

    org_module = by_code.get(module_code)
    if org_module is None:
        org_module = OrganizationModule(
            organization_id=tenant.organization_id,
            module_code=module_code,
            enabled=payload.enabled,
            config_json=payload.config_json or {},
            updated_by_user_id=tenant.user_id,
        )
        session.add(org_module)
    else:
        org_module.enabled = payload.enabled
        if payload.config_json is not None:
            org_module.config_json = payload.config_json
        org_module.updated_by_user_id = tenant.user_id

    await record_audit_event(
        session,
        action="module.configure",
        entity_type="organization_module",
        entity_id=module_code,
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "module_code": module_code,
            "enabled": payload.enabled,
            "data_preserved": True,
        },
    )
    await session.commit()
    await session.refresh(org_module)

    return ModuleRead(
        code=spec.code,
        name=spec.name,
        summary=spec.summary,
        depends_on=list(spec.depends_on),
        enabled=org_module.enabled,
        status_label=spec.status_label,
        sort_order=spec.sort_order,
        config_json=dict(org_module.config_json),
    )
