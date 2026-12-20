"""Approval-gated AI action proposals, SHA-256 payload binding, and replay protection."""

from __future__ import annotations

import hashlib
import json
import secrets
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any, Literal

from pydantic import BaseModel, Field
from pydantic import ValidationError as PydanticValidationError
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.ai.tool_registry import TOOLS_BY_ID
from nbos.core.errors import (
    AuthorizationError,
    ConflictError,
    ModuleDisabledError,
    NotFoundError,
    ValidationError,
)
from nbos.db.models import AIActionProposal
from nbos.db.repository import TenantContext
from nbos.schemas.ai import AIActionProposalCreate, AIActionProposalRead
from nbos.schemas.crm import CRMFollowUpTaskCreate, CRMInteractionCreate
from nbos.schemas.finance import FinanceInvoiceCreate, FinanceInvoiceItemCreate
from nbos.schemas.projects import ProjectCreate, ProjectPriority, ProjectTaskCreate
from nbos.schemas.tasks import TaskCreate, TaskPriority, TaskStatus, TaskUpdate
from nbos.services._helpers import org_today
from nbos.services.ai_usage_service import record_ai_execution
from nbos.services.audit_service import record_audit_event
from nbos.services.crm_service import add_interaction, create_crm_followup_task
from nbos.services.finance_service import create_invoice
from nbos.services.notification_service import create_notification
from nbos.services.project_service import create_project, create_project_task
from nbos.services.task_service import create_task, update_task

_PROPOSAL_TTL_HOURS = 24


class AITaskActionArgs(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=4000)
    priority: TaskPriority = "medium"
    assignee_user_id: uuid.UUID | None = None
    due_at: datetime | None = None


class AICrmFollowUpArgs(BaseModel):
    entity_type: Literal["lead", "contact", "company", "deal"]
    entity_id: uuid.UUID
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=4000)
    priority: TaskPriority = "medium"
    due_at: datetime | None = None
    assignee_user_id: uuid.UUID | None = None


class AICrmInteractionArgs(BaseModel):
    entity_type: Literal["lead", "contact", "company", "deal"]
    entity_id: uuid.UUID
    interaction_type: Literal["call", "email", "meeting", "note"] = "note"
    subject: str = Field(min_length=2, max_length=200)
    body: str = Field(default="", max_length=4000)


class AIProjectTaskArgs(BaseModel):
    project_id: uuid.UUID
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=4000)
    priority: TaskPriority = "medium"
    assignee_user_id: uuid.UUID | None = None
    milestone_id: uuid.UUID | None = None
    due_at: datetime | None = None


class AIDraftInvoiceArgs(BaseModel):
    customer_id: uuid.UUID
    issue_date: date | None = None
    due_date: date
    notes: str = Field(default="", max_length=2000)
    items: list[FinanceInvoiceItemCreate] = Field(min_length=1, max_length=25)


class AIUpdateTaskArgs(BaseModel):
    task_id: uuid.UUID
    status: TaskStatus | None = None
    priority: TaskPriority | None = None
    assignee_user_id: uuid.UUID | None = None
    due_at: datetime | None = None


class AICreateProjectArgs(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=4000)
    priority: ProjectPriority = "medium"
    customer_id: uuid.UUID | None = None
    start_date: date | None = None
    target_end_date: date | None = None


class AIDraftCommArgs(BaseModel):
    entity_type: Literal["lead", "contact", "company", "deal"] | None = None
    entity_id: uuid.UUID | None = None
    recipient_name: str = Field(min_length=1, max_length=160)
    channel: Literal["email", "note"] = "email"
    subject: str = Field(min_length=2, max_length=200)
    body: str = Field(min_length=5, max_length=4000)


_ACTION_RULES: dict[str, tuple[tuple[str, ...], str, type[BaseModel]]] = {
    "create_task": (("tasks",), "tasks.write", AITaskActionArgs),
    "update_task": (("tasks",), "tasks.write", AIUpdateTaskArgs),
    "create_project": (("projects",), "projects.write", AICreateProjectArgs),
    "create_crm_followup_task": (("crm", "tasks"), "crm.write", AICrmFollowUpArgs),
    "add_crm_interaction": (("crm",), "crm.write", AICrmInteractionArgs),
    "create_project_task": (("projects", "tasks"), "projects.write", AIProjectTaskArgs),
    "create_draft_invoice": (("finance", "erp_core"), "finance.write", AIDraftInvoiceArgs),
    "draft_customer_communication": (("crm",), "crm.write", AIDraftCommArgs),
}


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def _compute_payload_sha256(
    *,
    organization_id: uuid.UUID,
    action_type: str,
    arguments: dict[str, Any],
) -> str:
    canonical = json.dumps(
        {
            "organization_id": str(organization_id),
            "action_type": action_type,
            "arguments": arguments,
        },
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _to_proposal_read(row: AIActionProposal) -> AIActionProposalRead:
    return AIActionProposalRead(
        id=row.id,
        organization_id=row.organization_id,
        conversation_id=row.conversation_id,
        proposed_by_user_id=row.proposed_by_user_id,
        approved_by_user_id=row.approved_by_user_id,
        action_type=row.action_type,
        required_permission=row.required_permission,
        risk_level=row.risk_level,
        target_entity_type=row.target_entity_type,
        target_entity_id=row.target_entity_id,
        reason=row.reason,
        agent_run_id=row.agent_run_id,
        workflow_run_id=row.workflow_run_id,
        preview_summary=row.preview_summary,
        arguments_json=row.arguments_json,
        status=row.status,
        expires_at=row.expires_at,
        executed_at=row.executed_at,
        execution_result_json=row.execution_result_json,
        error_message=row.error_message,
        created_at=row.created_at,
    )


def _validate_and_normalize_action(
    *, tenant: TenantContext, action_type: str, raw_arguments: dict[str, Any]
) -> tuple[str, BaseModel, dict[str, Any], str]:
    if action_type not in _ACTION_RULES:
        raise ValidationError(
            f"Action type '{action_type}' is not in the allowlisted AI actions."
        )
    req_modules, req_perm, schema_cls = _ACTION_RULES[action_type]
    for mod in req_modules:
        if mod not in tenant.enabled_modules:
            raise ModuleDisabledError(mod)
    if req_perm not in tenant.permissions:
        raise AuthorizationError(
            f"Permission '{req_perm}' is required to propose '{action_type}'."
        )

    try:
        parsed = schema_cls.model_validate(raw_arguments)
    except PydanticValidationError as exc:
        raise ValidationError(
            f"Invalid arguments for AI action '{action_type}'.",
            details={"errors": exc.errors(include_url=False)},
        ) from exc

    normalized = parsed.model_dump(mode="json")
    label = normalized.get("title") or normalized.get("subject") or "business record"
    default_summary = f"{action_type}: {label}"
    return req_perm, parsed, normalized, default_summary[:295]


async def create_action_proposal(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: AIActionProposalCreate,
    ip_address: str,
    expires_in_hours: int = _PROPOSAL_TTL_HOURS,
    commit: bool = True,
) -> AIActionProposalRead:
    req_perm, _parsed, normalized_args, default_summary = _validate_and_normalize_action(
        tenant=tenant,
        action_type=payload.action_type,
        raw_arguments=payload.arguments,
    )
    digest = _compute_payload_sha256(
        organization_id=tenant.organization_id,
        action_type=payload.action_type,
        arguments=normalized_args,
    )
    idem_key = (payload.idempotency_key or secrets.token_hex(16)).strip()
    existing = (
        await session.execute(
            select(AIActionProposal).where(
                AIActionProposal.organization_id == tenant.organization_id,
                AIActionProposal.idempotency_key == idem_key,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        if existing.payload_sha256 != digest:
            raise ConflictError(
                "Idempotency key was already used for different action arguments."
            )
        return _to_proposal_read(existing)
    summary = (payload.preview_summary or default_summary).strip()[:295]
    tool_meta = TOOLS_BY_ID.get(payload.action_type)
    risk_level = tool_meta.risk_level if tool_meta else "sensitive_write"
    target_type = str(
        normalized_args.get("entity_type")
        or (
            "task"
            if payload.action_type == "update_task"
            else "project"
            if payload.action_type in {"create_project_task", "create_project"}
            else "customer"
            if payload.action_type == "create_draft_invoice"
            else ""
        )
    )[:48]
    target_id = str(
        normalized_args.get("entity_id")
        or normalized_args.get("task_id")
        or normalized_args.get("project_id")
        or normalized_args.get("customer_id")
        or ""
    )[:80]

    proposal = AIActionProposal(
        organization_id=tenant.organization_id,
        conversation_id=payload.conversation_id,
        proposed_by_user_id=tenant.user_id,
        action_type=payload.action_type,
        required_permission=req_perm,
        risk_level=risk_level,
        target_entity_type=target_type,
        target_entity_id=target_id,
        reason=payload.reason.strip()[:1000],
        agent_run_id=payload.agent_run_id,
        workflow_run_id=payload.workflow_run_id,
        preview_summary=summary,
        arguments_json=normalized_args,
        payload_sha256=digest,
        idempotency_key=idem_key,
        status="pending",
        expires_at=datetime.now(UTC) + timedelta(hours=expires_in_hours),
    )
    session.add(proposal)
    await session.flush()

    await record_audit_event(
        session,
        action="ai.action.propose",
        entity_type="ai_action_proposal",
        entity_id=str(proposal.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"action_type": proposal.action_type, "required_permission": req_perm},
    )
    if commit:
        await session.commit()
        await session.refresh(proposal)
    else:
        await session.flush()
    return _to_proposal_read(proposal)


async def list_action_proposals(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    status_filter: str | None = None,
    limit: int = 50,
) -> list[AIActionProposalRead]:
    stmt = (
        select(AIActionProposal)
        .where(AIActionProposal.organization_id == tenant.organization_id)
        .order_by(AIActionProposal.created_at.desc())
        .limit(limit)
    )
    if status_filter:
        stmt = stmt.where(AIActionProposal.status == status_filter)
    rows = (await session.execute(stmt)).scalars().all()
    now = datetime.now(UTC)
    result: list[AIActionProposalRead] = []
    for r in rows:
        if (
            r.required_permission
            and r.required_permission not in tenant.permissions
            and r.proposed_by_user_id != tenant.user_id
        ):
            continue
        item = _to_proposal_read(r)
        if item.status == "pending" and _as_utc(item.expires_at) <= now:
            item = item.model_copy(update={"status": "expired"})
        result.append(item)
    return result


async def approve_and_execute_action(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    proposal_id: uuid.UUID,
    ip_address: str,
) -> AIActionProposalRead:
    proposal = (
        await session.execute(
            select(AIActionProposal).where(
                AIActionProposal.id == proposal_id,
                AIActionProposal.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if proposal is None:
        raise NotFoundError("AI action proposal was not found.")

    if proposal.status != "pending":
        raise ConflictError(
            f"Action proposal already finalized with status '{proposal.status}' (replay rejected)."
        )

    now = datetime.now(UTC)
    if _as_utc(proposal.expires_at) <= now:
        proposal.status = "expired"
        proposal.error_message = "Approval window expired before execution."
        await record_audit_event(
            session,
            action="ai.action.expired",
            entity_type="ai_action_proposal",
            entity_id=str(proposal.id),
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            ip_address=ip_address,
            outcome="failure",
        )
        await session.commit()
        raise ConflictError("Approval window expired; propose a fresh action instead.")

    expected_sha = _compute_payload_sha256(
        organization_id=tenant.organization_id,
        action_type=proposal.action_type,
        arguments=proposal.arguments_json,
    )
    if expected_sha != proposal.payload_sha256:
        raise ConflictError("Action payload integrity check failed; execution blocked.")

    req_perm, parsed_args, _norm, _sum = _validate_and_normalize_action(
        tenant=tenant,
        action_type=proposal.action_type,
        raw_arguments=proposal.arguments_json,
    )
    proposal_id_val = proposal.id
    proposal_action_type = proposal.action_type
    proposal_preview_summary = proposal.preview_summary

    # Atomically claim pending proposal to prevent concurrent duplicate execution
    claim = await session.execute(
        update(AIActionProposal)
        .where(
            AIActionProposal.id == proposal_id_val,
            AIActionProposal.organization_id == tenant.organization_id,
            AIActionProposal.status == "pending",
        )
        .values(status="executing", approved_by_user_id=tenant.user_id)
    )
    if int(getattr(claim, "rowcount", 0) or 0) != 1:
        await session.rollback()
        raise ConflictError(
            "Action proposal is already executing or finalized (replay rejected)."
        )
    await session.commit()

    try:
        exec_result: dict[str, Any] = {}
        if isinstance(parsed_args, AITaskActionArgs):
            task = await create_task(
                session,
                tenant=tenant,
                payload=TaskCreate(
                    title=parsed_args.title,
                    description=parsed_args.description,
                    priority=parsed_args.priority,
                    assignee_user_id=parsed_args.assignee_user_id,
                    due_at=parsed_args.due_at,
                    source_module="ai_assistant",
                    source_entity_type="ai_action",
                    source_entity_id=proposal.id,
                ),
                ip_address=ip_address,
                commit=False,
            )
            exec_result = {"task_id": str(task.id), "title": task.title}
        elif isinstance(parsed_args, AIUpdateTaskArgs):
            updated = await update_task(
                session,
                tenant=tenant,
                task_id=parsed_args.task_id,
                payload=TaskUpdate(
                    status=parsed_args.status,
                    priority=parsed_args.priority,
                    assignee_user_id=parsed_args.assignee_user_id,
                    due_at=parsed_args.due_at,
                ),
                ip_address=ip_address,
                commit=False,
            )
            exec_result = {
                "task_id": str(updated.id),
                "title": updated.title,
                "status": updated.status,
            }
        elif isinstance(parsed_args, AICreateProjectArgs):
            proj = await create_project(
                session,
                tenant=tenant,
                payload=ProjectCreate(
                    name=parsed_args.name,
                    description=parsed_args.description,
                    priority=parsed_args.priority,
                    customer_id=parsed_args.customer_id,
                    start_date=parsed_args.start_date,
                    target_end_date=parsed_args.target_end_date,
                ),
                ip_address=ip_address,
                commit=False,
            )
            exec_result = {
                "project_id": str(proj.id),
                "code": proj.code,
                "name": proj.name,
            }
        elif isinstance(parsed_args, AICrmFollowUpArgs):
            task = await create_crm_followup_task(
                session,
                tenant=tenant,
                entity_type=parsed_args.entity_type,
                entity_id=parsed_args.entity_id,
                payload=CRMFollowUpTaskCreate(
                    title=parsed_args.title,
                    description=parsed_args.description,
                    priority=parsed_args.priority,
                    due_at=parsed_args.due_at,
                    assignee_user_id=parsed_args.assignee_user_id,
                ),
                ip_address=ip_address,
                commit=False,
            )
            exec_result = {"task_id": str(task.id), "entity_id": str(parsed_args.entity_id)}
        elif isinstance(parsed_args, AICrmInteractionArgs):
            inter = await add_interaction(
                session,
                tenant=tenant,
                entity_type=parsed_args.entity_type,
                entity_id=parsed_args.entity_id,
                payload=CRMInteractionCreate(
                    interaction_type=parsed_args.interaction_type,
                    subject=parsed_args.subject,
                    body=parsed_args.body,
                ),
                ip_address=ip_address,
                commit=False,
            )
            exec_result = {"interaction_id": str(inter.id)}
        elif isinstance(parsed_args, AIProjectTaskArgs):
            task = await create_project_task(
                session,
                tenant=tenant,
                project_id=parsed_args.project_id,
                payload=ProjectTaskCreate(
                    title=parsed_args.title,
                    description=parsed_args.description,
                    priority=parsed_args.priority,
                    assignee_user_id=parsed_args.assignee_user_id,
                    milestone_id=parsed_args.milestone_id,
                    due_at=parsed_args.due_at,
                ),
                ip_address=ip_address,
                commit=False,
            )
            exec_result = {"task_id": str(task.id), "project_id": str(parsed_args.project_id)}
        elif isinstance(parsed_args, AIDraftInvoiceArgs):
            inv = await create_invoice(
                session,
                tenant=tenant,
                payload=FinanceInvoiceCreate(
                    customer_id=parsed_args.customer_id,
                    issue_date=parsed_args.issue_date or org_today(tenant.organization_timezone),
                    due_date=parsed_args.due_date,
                    status="draft",
                    notes=parsed_args.notes,
                    items=parsed_args.items,
                ),
                ip_address=ip_address,
                commit=False,
            )
            exec_result = {
                "invoice_id": str(inv.id),
                "invoice_number": inv.invoice_number,
                "status": inv.status,
            }
        elif isinstance(parsed_args, AIDraftCommArgs):
            inter_id: str | None = None
            if parsed_args.entity_type and parsed_args.entity_id:
                inter = await add_interaction(
                    session,
                    tenant=tenant,
                    entity_type=parsed_args.entity_type,
                    entity_id=parsed_args.entity_id,
                    payload=CRMInteractionCreate(
                        interaction_type=parsed_args.channel,
                        subject=f"[DRAFT - NOT SENT] {parsed_args.subject}"[:200],
                        body=parsed_args.body,
                    ),
                    ip_address=ip_address,
                    commit=False,
                )
                inter_id = str(inter.id)
            await create_notification(
                session,
                organization_id=tenant.organization_id,
                recipient_user_id=tenant.user_id,
                category="ai_draft",
                title=f"Draft ready (not sent): {parsed_args.subject[:120]}",
                body=(
                    f"Prepared draft for {parsed_args.recipient_name}. "
                    "External delivery requires manual review and send."
                ),
                action_url="/app/ai/actions",
                required_permission="crm.read",
            )
            exec_result = {
                "status": "draft_prepared_not_sent",
                "external_send": False,
                "recipient_name": parsed_args.recipient_name,
                "channel": parsed_args.channel,
                "subject": parsed_args.subject,
                "body": parsed_args.body,
                "crm_interaction_id": inter_id,
            }

        locked_proposal = (
            await session.execute(
                select(AIActionProposal).where(
                    AIActionProposal.id == proposal_id_val,
                    AIActionProposal.organization_id == tenant.organization_id,
                )
            )
        ).scalar_one()
        locked_proposal.status = "approved_executed"
        locked_proposal.approved_by_user_id = tenant.user_id
        locked_proposal.executed_at = datetime.now(UTC)
        locked_proposal.execution_result_json = exec_result
        locked_proposal.error_message = ""

        await record_ai_execution(
            session,
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            provider="nbos",
            model="controlled_action",
            request_type="action_execution",
            action_type=proposal_action_type,
            prompt_summary=proposal_preview_summary,
            approval_status="approved",
            status="success",
            metadata={"proposal_id": str(proposal_id_val), "required_permission": req_perm},
        )
        safe_audit_result = {
            k: v for k, v in exec_result.items() if k != "body"
        }
        await record_audit_event(
            session,
            action="ai.action.approve_execute",
            entity_type="ai_action_proposal",
            entity_id=str(proposal_id_val),
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            ip_address=ip_address,
            metadata={"action_type": proposal_action_type, "result": safe_audit_result},
        )
        await session.commit()
        proposal = locked_proposal
    except Exception as exc:
        await session.rollback()
        failed_proposal = (
            await session.execute(
                select(AIActionProposal).where(
                    AIActionProposal.id == proposal_id_val,
                    AIActionProposal.organization_id == tenant.organization_id,
                )
            )
        ).scalar_one()
        failed_proposal.status = "failed"
        failed_proposal.approved_by_user_id = tenant.user_id
        failed_proposal.error_message = str(exc)[:1000]
        await record_audit_event(
            session,
            action="ai.action.execute_failed",
            entity_type="ai_action_proposal",
            entity_id=str(proposal_id_val),
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            ip_address=ip_address,
            outcome="failure",
            metadata={"error": str(exc)[:250]},
        )
        await session.commit()
        raise

    await session.refresh(proposal)
    return _to_proposal_read(proposal)


async def reject_action_proposal(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    proposal_id: uuid.UUID,
    reason: str,
    ip_address: str,
) -> AIActionProposalRead:
    proposal = (
        await session.execute(
            select(AIActionProposal).where(
                AIActionProposal.id == proposal_id,
                AIActionProposal.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if proposal is None:
        raise NotFoundError("AI action proposal was not found.")
    if proposal.status != "pending":
        raise ConflictError(
            f"Cannot reject proposal already finalized as '{proposal.status}'."
        )

    proposal.status = "rejected"
    proposal.approved_by_user_id = tenant.user_id
    proposal.error_message = reason.strip()[:500]
    await record_audit_event(
        session,
        action="ai.action.reject",
        entity_type="ai_action_proposal",
        entity_id=str(proposal.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"action_type": proposal.action_type, "reason": proposal.error_message},
    )
    await session.commit()
    await session.refresh(proposal)
    return _to_proposal_read(proposal)
