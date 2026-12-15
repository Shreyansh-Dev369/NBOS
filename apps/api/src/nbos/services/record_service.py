"""Tenant-isolated and module-gated BusinessRecord service."""

from __future__ import annotations

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.core.errors import AuthorizationError, ModuleDisabledError, NotFoundError, ValidationError
from nbos.db.models import BusinessRecord
from nbos.db.repository import TenantContext, TenantScopedRepository
from nbos.domain.modules import MODULES_BY_CODE
from nbos.schemas.platform import BusinessRecordCreate, BusinessRecordUpdate
from nbos.services.audit_service import record_audit_event


def _permission_for_module(module_code: str, verb: str) -> str:
    if module_code == "ai_assistant":
        return "ai.use" if verb == "read" else "ai.knowledge.write"
    return f"{module_code}.{verb}"


def _enforce_module_access(tenant: TenantContext, module_code: str, verb: str) -> None:
    if module_code not in MODULES_BY_CODE:
        raise ValidationError(f"Unknown module '{module_code}'.")
    if module_code not in tenant.enabled_modules:
        raise ModuleDisabledError(module_code)
    required = _permission_for_module(module_code, verb)
    if required not in tenant.permissions:
        raise AuthorizationError(f"Missing required permission '{required}'.")


async def list_records(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    module_code: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[BusinessRecord], int]:
    repo = TenantScopedRepository(session, BusinessRecord)
    stmt = repo.scoped_select(tenant).where(BusinessRecord.archived_at.is_(None))
    count_stmt = select(func.count(BusinessRecord.id)).where(
        BusinessRecord.organization_id == tenant.organization_id,
        BusinessRecord.archived_at.is_(None),
    )

    if module_code:
        _enforce_module_access(tenant, module_code, "read")
        stmt = stmt.where(BusinessRecord.module_code == module_code)
        count_stmt = count_stmt.where(BusinessRecord.module_code == module_code)
    else:
        readable_modules = [
            code
            for code in tenant.enabled_modules
            if _permission_for_module(code, "read") in tenant.permissions
        ]
        if not readable_modules:
            return [], 0
        stmt = stmt.where(BusinessRecord.module_code.in_(readable_modules))
        count_stmt = count_stmt.where(BusinessRecord.module_code.in_(readable_modules))

    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(
            stmt.order_by(BusinessRecord.created_at.desc()).limit(limit).offset(offset)
        )
    ).scalars().all()
    return list(rows), total


async def create_record(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: BusinessRecordCreate,
    ip_address: str,
) -> BusinessRecord:
    _enforce_module_access(tenant, payload.module_code, "write")
    record = BusinessRecord(
        organization_id=tenant.organization_id,
        module_code=payload.module_code,
        record_type=payload.record_type.strip(),
        title=payload.title.strip(),
        status=payload.status.strip(),
        owner_user_id=tenant.user_id,
        created_by_user_id=tenant.user_id,
        data_json=payload.data_json,
    )
    session.add(record)
    await session.flush()

    await record_audit_event(
        session,
        action="record.create",
        entity_type="business_record",
        entity_id=str(record.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"module_code": record.module_code, "record_type": record.record_type},
    )
    await session.commit()
    await session.refresh(record)
    return record


async def get_record(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    record_id: uuid.UUID,
) -> BusinessRecord:
    repo = TenantScopedRepository(session, BusinessRecord)
    record = await repo.get_by_id(tenant, record_id)
    if record is None:
        raise NotFoundError("Business record was not found.")
    _enforce_module_access(tenant, record.module_code, "read")
    return record


async def update_record(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    record_id: uuid.UUID,
    payload: BusinessRecordUpdate,
    ip_address: str,
) -> BusinessRecord:
    repo = TenantScopedRepository(session, BusinessRecord)
    record = await repo.get_by_id(tenant, record_id)
    if record is None:
        raise NotFoundError("Business record was not found.")
    _enforce_module_access(tenant, record.module_code, "write")

    if payload.title is not None:
        record.title = payload.title.strip()
    if payload.status is not None:
        record.status = payload.status.strip()
    if payload.data_json is not None:
        record.data_json = payload.data_json

    await record_audit_event(
        session,
        action="record.update",
        entity_type="business_record",
        entity_id=str(record.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"module_code": record.module_code, "status": record.status},
    )
    await session.commit()
    await session.refresh(record)
    return record
