"""Idempotent seeding of canonical permission and module catalogs."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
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
            try:
                async with session.begin_nested():
                    perm = Permission(
                        code=spec.code,
                        module_code=spec.module_code,
                        description=spec.description,
                    )
                    session.add(perm)
                    await session.flush()
                existing_perms[spec.code] = perm
            except IntegrityError:
                loaded_perm = (
                    await session.execute(
                        select(Permission).where(Permission.code == spec.code)
                    )
                ).scalar_one()
                existing_perms[spec.code] = loaded_perm
        else:
            existing_perms[spec.code].module_code = spec.module_code
            existing_perms[spec.code].description = spec.description

    existing_modules = {
        m.code: m
        for m in (await session.execute(select(ModuleDefinition))).scalars().all()
    }
    for mod_spec in MODULE_CATALOG:
        if mod_spec.code not in existing_modules:
            try:
                async with session.begin_nested():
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
            except IntegrityError:
                pass
        else:
            mod = existing_modules[mod_spec.code]
            mod.name = mod_spec.name
            mod.summary = mod_spec.summary
            mod.depends_on = list(mod_spec.depends_on)
            mod.default_enabled = mod_spec.default_enabled
            mod.sort_order = mod_spec.sort_order

    await session.flush()
    return existing_perms
