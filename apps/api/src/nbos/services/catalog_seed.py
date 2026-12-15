"""Idempotent seeding of canonical permission and module catalogs."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.db.models import ModuleDefinition, Permission
from nbos.domain.modules import MODULE_CATALOG
from nbos.domain.permissions import PERMISSION_CATALOG


async def ensure_catalog_seeded(session: AsyncSession) -> dict[str, Permission]:
    """Ensure global `permissions` and `modules` tables match canonical domain definitions."""
    existing_perms = {
        p.code: p
        for p in (await session.execute(select(Permission))).scalars().all()
    }
    for spec in PERMISSION_CATALOG:
        if spec.code not in existing_perms:
            perm = Permission(
                code=spec.code,
                module_code=spec.module_code,
                description=spec.description,
            )
            session.add(perm)
            existing_perms[spec.code] = perm

    existing_modules = {
        m.code: m
        for m in (await session.execute(select(ModuleDefinition))).scalars().all()
    }
    for mod_spec in MODULE_CATALOG:
        if mod_spec.code not in existing_modules:
            mod = ModuleDefinition(
                code=mod_spec.code,
                name=mod_spec.name,
                summary=mod_spec.summary,
                depends_on=list(mod_spec.depends_on),
                default_enabled=mod_spec.default_enabled,
                sort_order=mod_spec.sort_order,
            )
            session.add(mod)

    await session.flush()
    return existing_perms
