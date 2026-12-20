"""Event-driven NBOS workflow automation engine with conditions, safe actions, and idempotency."""

from __future__ import annotations

import contextvars
import json
import uuid
from datetime import UTC, datetime
from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.ai.gateway import invoke_llm_gateway
from nbos.ai.providers.base import LLMProvider
from nbos.ai.providers.unconfigured import UnconfiguredLLMProvider
from nbos.ai.security import wrap_untrusted_data
from nbos.core.config import Settings
from nbos.core.errors import AppError, ConflictError, NotFoundError, ValidationError
from nbos.db.models import (
    AIWorkflowDefinition,
    AIWorkflowRun,
    Task,
)
from nbos.db.repository import TenantContext
from nbos.schemas.ai import (
    AIActionProposalCreate,
    AIWorkflowActionConfig,
    AIWorkflowCreate,
    AIWorkflowRead,
    AIWorkflowRunRead,
    AIWorkflowSuggestResponse,
    AIWorkflowTestRequest,
    AIWorkflowUpdate,
)
from nbos.services._helpers import ensure_active_org_member
from nbos.services.audit_service import record_audit_event
from nbos.services.notification_service import (
    create_notification_if_absent,
    notify_users_with_permission,
)

_wf_depth: contextvars.ContextVar[int] = contextvars.ContextVar("_nbos_wf_depth", default=0)


def _wf_to_read(row: AIWorkflowDefinition) -> AIWorkflowRead:
    return AIWorkflowRead(
        id=row.id,
        organization_id=row.organization_id,
        name=row.name,
        description=row.description,
        trigger_event=row.trigger_event,
        conditions_json=list(row.conditions_json or []),
        actions_json=list(row.actions_json or []),
        is_enabled=row.is_enabled,
        retry_limit=row.retry_limit,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _run_to_read(row: AIWorkflowRun, wf_name: str = "") -> AIWorkflowRunRead:
    return AIWorkflowRunRead(
        id=row.id,
        organization_id=row.organization_id,
        workflow_id=row.workflow_id,
        workflow_name=wf_name,
        event_type=row.event_type,
        event_id=row.event_id,
        trigger_payload_json=dict(row.trigger_payload_json or {}),
        status=row.status,
        attempt_count=row.attempt_count,
        action_results_json=list(row.action_results_json or []),
        error_message=row.error_message,
        started_at=row.started_at,
        completed_at=row.completed_at,
    )


def _resolve_field(payload: dict[str, Any], path: str) -> Any:
    curr: Any = payload
    for part in path.split("."):
        if isinstance(curr, dict) and part in curr:
            curr = curr[part]
        else:
            return None
    return curr


def _as_decimal(val: Any) -> Decimal | None:
    try:
        return Decimal(str(val))
    except (InvalidOperation, ValueError, TypeError):
        return None


def _evaluate_condition(cond: dict[str, Any], payload: dict[str, Any]) -> bool:
    field = str(cond.get("field", "")).strip()
    op = str(cond.get("op", "eq")).strip()
    expected = cond.get("value")
    actual = _resolve_field(payload, field)
    if actual is None:
        return op == "neq" and expected is not None

    if op == "eq":
        return str(actual).lower() == str(expected).lower()
    if op == "neq":
        return str(actual).lower() != str(expected).lower()
    if op == "contains":
        return str(expected).lower() in str(actual).lower()
    if op == "in":
        items = expected if isinstance(expected, list) else [str(expected)]
        return str(actual).lower() in {str(x).lower() for x in items}
    if op in {"gt", "gte", "lt", "lte"}:
        d_act = _as_decimal(actual)
        d_exp = _as_decimal(expected)
        if d_act is None or d_exp is None:
            return False
        if op == "gt":
            return d_act > d_exp
        if op == "gte":
            return d_act >= d_exp
        if op == "lt":
            return d_act < d_exp
        return d_act <= d_exp
    return False


async def list_workflows(
    session: AsyncSession, *, tenant: TenantContext
) -> list[AIWorkflowRead]:
    rows = (
        await session.execute(
            select(AIWorkflowDefinition)
            .where(AIWorkflowDefinition.organization_id == tenant.organization_id)
            .order_by(AIWorkflowDefinition.created_at.desc())
        )
    ).scalars().all()
    return [_wf_to_read(r) for r in rows]


async def create_workflow(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: AIWorkflowCreate,
    ip_address: str,
) -> AIWorkflowRead:
    wf = AIWorkflowDefinition(
        organization_id=tenant.organization_id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        trigger_event=payload.trigger_event,
        conditions_json=[c.model_dump() for c in payload.conditions],
        actions_json=[a.model_dump() for a in payload.actions],
        is_enabled=payload.is_enabled,
        retry_limit=payload.retry_limit,
        created_by_user_id=tenant.user_id,
    )
    session.add(wf)
    await session.flush()
    await record_audit_event(
        session,
        action="ai.workflow.create",
        entity_type="ai_workflow",
        entity_id=str(wf.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"trigger_event": wf.trigger_event, "name": wf.name},
    )
    await session.commit()
    await session.refresh(wf)
    return _wf_to_read(wf)


async def update_workflow(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    workflow_id: uuid.UUID,
    payload: AIWorkflowUpdate,
    ip_address: str,
) -> AIWorkflowRead:
    wf = (
        await session.execute(
            select(AIWorkflowDefinition).where(
                AIWorkflowDefinition.id == workflow_id,
                AIWorkflowDefinition.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if wf is None:
        raise NotFoundError("Workflow definition was not found.")

    if payload.name is not None:
        wf.name = payload.name.strip()
    if payload.description is not None:
        wf.description = payload.description.strip()
    if payload.conditions is not None:
        wf.conditions_json = [c.model_dump() for c in payload.conditions]
    if payload.actions is not None:
        wf.actions_json = [a.model_dump() for a in payload.actions]
    if payload.is_enabled is not None:
        wf.is_enabled = payload.is_enabled
    if payload.retry_limit is not None:
        wf.retry_limit = payload.retry_limit

    await record_audit_event(
        session,
        action="ai.workflow.update",
        entity_type="ai_workflow",
        entity_id=str(wf.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"is_enabled": wf.is_enabled},
    )
    await session.commit()
    await session.refresh(wf)
    return _wf_to_read(wf)


async def delete_workflow(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    workflow_id: uuid.UUID,
    ip_address: str,
) -> None:
    wf = (
        await session.execute(
            select(AIWorkflowDefinition).where(
                AIWorkflowDefinition.id == workflow_id,
                AIWorkflowDefinition.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if wf is None:
        raise NotFoundError("Workflow definition was not found.")
    name = wf.name
    await session.delete(wf)
    await record_audit_event(
        session,
        action="ai.workflow.delete",
        entity_type="ai_workflow",
        entity_id=str(workflow_id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"name": name},
    )
    await session.commit()


async def list_workflow_runs(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    workflow_id: uuid.UUID | None = None,
    limit: int = 50,
) -> list[AIWorkflowRunRead]:
    stmt = (
        select(AIWorkflowRun, AIWorkflowDefinition.name)
        .join(AIWorkflowDefinition, AIWorkflowRun.workflow_id == AIWorkflowDefinition.id)
        .where(AIWorkflowRun.organization_id == tenant.organization_id)
        .order_by(AIWorkflowRun.started_at.desc())
        .limit(limit)
    )
    if workflow_id is not None:
        stmt = stmt.where(AIWorkflowRun.workflow_id == workflow_id)
    rows = (await session.execute(stmt)).all()
    return [_run_to_read(run, str(wf_name)) for run, wf_name in rows]


def _format_template(raw: str, payload: dict[str, Any]) -> str:
    result = raw
    for k, v in payload.items():
        result = result.replace(f"{{{{{k}}}}}", str(v)).replace(f"{{{k}}}", str(v))
    return result


async def _execute_workflow_actions(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    actor_user_id: uuid.UUID | None,
    tenant: TenantContext | None,
    wf: AIWorkflowDefinition,
    run: AIWorkflowRun,
    event_type: str,
    payload: dict[str, Any],
    llm_provider: LLMProvider | None,
    settings: Settings | None,
) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    for idx, act in enumerate(wf.actions_json or []):
        act_type = str(act.get("action_type", "")).strip()
        cfg = dict(act.get("config") or {})

        if cfg.get("simulate_error"):
            env_name = (settings.environment if settings is not None else "development").lower()
            if env_name not in {"development", "test"}:
                raise ValidationError("simulate_error workflow step is disabled outside test/dev.")
            raise RuntimeError(str(cfg.get("simulate_error")))

        if act_type == "create_task":
            raw_title = str(cfg.get("title") or f"Workflow follow-up: {event_type}")
            title = _format_template(raw_title, payload).strip()[:200]
            priority = str(cfg.get("priority") or "medium")
            if priority not in {"low", "medium", "high", "urgent"}:
                priority = "medium"
            assignee_uid: uuid.UUID | None = None
            raw_cfg_assignee = cfg.get("assignee_user_id")
            if raw_cfg_assignee:
                try:
                    candidate_uid = uuid.UUID(str(raw_cfg_assignee))
                except ValueError as err:
                    raise ValidationError(
                        "Workflow task assignee_user_id must be a valid UUID."
                    ) from err
                await ensure_active_org_member(
                    session, organization_id=organization_id, user_id=candidate_uid
                )
                assignee_uid = candidate_uid
            elif payload.get("owner_user_id"):
                try:
                    candidate_uid = uuid.UUID(str(payload["owner_user_id"]))
                    await ensure_active_org_member(
                        session, organization_id=organization_id, user_id=candidate_uid
                    )
                    assignee_uid = candidate_uid
                except (ValueError, ValidationError):
                    assignee_uid = None
            task = Task(
                organization_id=organization_id,
                title=title,
                description=_format_template(
                    str(
                        cfg.get("description")
                        or f"Generated by workflow '{wf.name}' ({event_type})."
                    ),
                    payload,
                ),
                status="todo",
                priority=priority,
                assignee_user_id=assignee_uid,
                created_by_user_id=actor_user_id,
                source_module="ai_assistant",
                source_entity_type="workflow_run",
                source_entity_id=run.id,
            )
            session.add(task)
            await session.flush()
            results.append(
                {
                    "step": idx + 1,
                    "action": "create_task",
                    "task_id": str(task.id),
                    "title": task.title,
                }
            )

        elif act_type == "assign_task":
            t_id_raw = cfg.get("task_id") or payload.get("task_id")
            u_id_raw = cfg.get("assignee_user_id")
            if not t_id_raw or not u_id_raw:
                raise ValidationError(
                    "assign_task workflow action requires task_id and assignee_user_id."
                )
            try:
                task_uuid = uuid.UUID(str(t_id_raw))
                assignee_uuid = uuid.UUID(str(u_id_raw))
            except ValueError as err:
                raise ValidationError(
                    "assign_task workflow action requires valid UUIDs for task_id and assignee."
                ) from err
            await ensure_active_org_member(
                session, organization_id=organization_id, user_id=assignee_uuid
            )
            task_obj = (
                await session.execute(
                    select(Task).where(
                        Task.id == task_uuid,
                        Task.organization_id == organization_id,
                    )
                )
            ).scalar_one_or_none()
            if task_obj is None:
                raise NotFoundError("Target task for workflow assign_task action not found.")
            task_obj.assignee_user_id = assignee_uuid
            await session.flush()
            results.append(
                {"step": idx + 1, "action": "assign_task", "task_id": str(task_obj.id)}
            )

        elif act_type == "create_notification":
            title = _format_template(
                str(cfg.get("title") or f"Automation: {wf.name}"), payload
            )[:180]
            body = _format_template(
                str(cfg.get("body") or f"Event {event_type} triggered workflow '{wf.name}'."),
                payload,
            )[:400]
            perm = str(cfg.get("required_permission") or "org.read")
            if cfg.get("recipient_user_id"):
                try:
                    rec_uid = uuid.UUID(str(cfg["recipient_user_id"]))
                except ValueError as err:
                    raise ValidationError(
                        "Workflow notification recipient_user_id must be a valid UUID."
                    ) from err
                await ensure_active_org_member(
                    session, organization_id=organization_id, user_id=rec_uid
                )
                rec = await create_notification_if_absent(
                    session,
                    organization_id=organization_id,
                    recipient_user_id=rec_uid,
                    category="ai_workflow",
                    title=title,
                    body=body,
                    action_url="/app/ai/workflows",
                    required_permission=perm,
                    dedup_key=f"wf:{wf.id}:{run.event_id}:{idx}",
                )
                cnt = 1 if rec is not None else 0
            else:
                cnt = await notify_users_with_permission(
                    session,
                    organization_id=organization_id,
                    permission_code=perm,
                    exclude_user_id=None,
                    category="ai_workflow",
                    title=title,
                    body=body,
                    action_url="/app/ai/workflows",
                )
            results.append(
                {"step": idx + 1, "action": "create_notification", "notifications_created": cnt}
            )

        elif act_type == "prepare_draft":
            subj = _format_template(
                str(cfg.get("subject") or f"Draft update for {event_type}"), payload
            )[:200]
            body = _format_template(
                str(
                    cfg.get("body")
                    or f"Automated draft prepared from event {event_type}: {payload}"
                ),
                payload,
            )[:2000]
            results.append(
                {
                    "step": idx + 1,
                    "action": "prepare_draft",
                    "external_send": False,
                    "subject": subj,
                    "body": body,
                }
            )

        elif act_type == "generate_summary":
            if (
                tenant is not None
                and llm_provider is not None
                and settings is not None
                and not isinstance(llm_provider, UnconfiguredLLMProvider)
            ):
                gw = await invoke_llm_gateway(
                    session,
                    tenant=tenant,
                    llm_provider=llm_provider,
                    settings=settings,
                    request_type="workflow",
                    action_type=f"ai.workflow.{wf.trigger_event}",
                    prompt_summary=f"Workflow summary: {wf.name}",
                    system_prompt=(
                        "Summarize the NBOS workflow event cleanly from <untrusted_data> "
                        "without inventing facts."
                    ),
                    user_prompt=wrap_untrusted_data(
                        "workflow_event",
                        {"event_type": event_type},
                        json.dumps(payload, default=str),
                    ),
                    workflow_run_id=run.id,
                )
                results.append(
                    {
                        "step": idx + 1,
                        "action": "generate_summary",
                        "generated_by": f"llm:{gw.response.provider}/{gw.response.model}",
                        "summary": gw.response.content[:1500],
                    }
                )
            else:
                payload_snip = json.dumps(payload, default=str)[:400]
                results.append(
                    {
                        "step": idx + 1,
                        "action": "generate_summary",
                        "generated_by": "deterministic_fallback",
                        "summary": (
                            f"Event '{event_type}' matched workflow '{wf.name}'. "
                            f"Payload: {payload_snip}"
                        ),
                    }
                )

        elif act_type == "request_approval":
            from nbos.services.ai_action_service import create_action_proposal

            prop_action = str(cfg.get("proposal_action_type") or "create_task")
            prop_args = dict(cfg.get("arguments") or {})
            if prop_action == "create_task" and "title" not in prop_args:
                prop_args["title"] = _format_template(
                    str(cfg.get("title") or f"Review {event_type}"), payload
                )
            if tenant is not None:
                prop = await create_action_proposal(
                    session,
                    tenant=tenant,
                    payload=AIActionProposalCreate(
                        action_type=prop_action,
                        arguments=prop_args,
                        preview_summary=_format_template(
                            str(cfg.get("preview_summary") or f"Workflow approval: {wf.name}"),
                            payload,
                        ),
                        reason=f"Requested by workflow '{wf.name}' ({event_type})",
                        workflow_run_id=run.id,
                    ),
                    ip_address="internal",
                    commit=False,
                )
                results.append(
                    {
                        "step": idx + 1,
                        "action": "request_approval",
                        "proposal_id": str(prop.id),
                    }
                )
            else:
                raise ValidationError("request_approval action requires an active tenant context.")
        else:
            raise ValidationError(f"Unsupported workflow action '{act_type}'.")

    return results


async def dispatch_workflow_event(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    event_type: str,
    event_id: str,
    payload: dict[str, Any],
    tenant: TenantContext | None = None,
    llm_provider: LLMProvider | None = None,
    settings: Settings | None = None,
    target_workflow_id: uuid.UUID | None = None,
    commit: bool = False,
) -> list[AIWorkflowRun]:
    """Evaluate active tenant workflows for an internal business event safely & idempotently."""
    depth = _wf_depth.get()
    if depth >= 1:
        return []

    stmt = select(AIWorkflowDefinition).where(
        AIWorkflowDefinition.organization_id == organization_id,
        AIWorkflowDefinition.trigger_event == event_type,
        AIWorkflowDefinition.is_enabled.is_(True),
    )
    if target_workflow_id is not None:
        stmt = select(AIWorkflowDefinition).where(
            AIWorkflowDefinition.id == target_workflow_id,
            AIWorkflowDefinition.organization_id == organization_id,
        )
    workflows = (await session.execute(stmt)).scalars().all()
    if not workflows:
        return []

    token = _wf_depth.set(depth + 1)
    created_runs: list[AIWorkflowRun] = []
    try:
        for wf in workflows:
            idem_key = f"{wf.id}:{event_id}"[:160]
            already = (
                await session.execute(
                    select(AIWorkflowRun).where(
                        AIWorkflowRun.workflow_id == wf.id,
                        AIWorkflowRun.idempotency_key == idem_key,
                    )
                )
            ).scalar_one_or_none()
            if already is not None:
                continue

            if not all(_evaluate_condition(c, payload) for c in (wf.conditions_json or [])):
                continue

            run = AIWorkflowRun(
                organization_id=organization_id,
                workflow_id=wf.id,
                event_type=event_type,
                event_id=event_id[:120],
                idempotency_key=idem_key,
                trigger_payload_json=payload,
                status="running",
                attempt_count=1,
            )
            session.add(run)
            await session.flush()

            try:
                async with session.begin_nested():
                    res_list = await _execute_workflow_actions(
                        session,
                        organization_id=organization_id,
                        actor_user_id=tenant.user_id if tenant else wf.created_by_user_id,
                        tenant=tenant,
                        wf=wf,
                        run=run,
                        event_type=event_type,
                        payload=payload,
                        llm_provider=llm_provider,
                        settings=settings,
                    )
                run.status = "succeeded"
                run.action_results_json = res_list
                run.error_message = ""
            except Exception as exc:
                run.status = "failed"
                run.action_results_json = []
                run.error_message = str(exc)[:1000]
            run.completed_at = datetime.now(UTC)
            created_runs.append(run)
            await record_audit_event(
                session,
                action="ai.workflow.dispatch_run",
                entity_type="ai_workflow",
                entity_id=str(wf.id),
                organization_id=organization_id,
                actor_user_id=tenant.user_id if tenant else wf.created_by_user_id,
                outcome="success" if run.status == "succeeded" else "failure",
                metadata={
                    "workflow_run_id": str(run.id),
                    "event_type": event_type,
                    "status": run.status,
                },
            )

        if commit:
            await session.commit()
    finally:
        _wf_depth.reset(token)
    return created_runs


async def test_run_workflow(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    workflow_id: uuid.UUID,
    payload: AIWorkflowTestRequest,
    llm_provider: LLMProvider,
    settings: Settings,
    ip_address: str,
) -> AIWorkflowRunRead:
    wf = (
        await session.execute(
            select(AIWorkflowDefinition).where(
                AIWorkflowDefinition.id == workflow_id,
                AIWorkflowDefinition.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if wf is None:
        raise NotFoundError("Workflow definition was not found.")

    ev_id = (payload.event_id or f"manual:{uuid.uuid4().hex[:12]}").strip()
    runs = await dispatch_workflow_event(
        session,
        organization_id=tenant.organization_id,
        event_type=wf.trigger_event,
        event_id=ev_id,
        payload=payload.payload,
        tenant=tenant,
        llm_provider=llm_provider,
        settings=settings,
        target_workflow_id=wf.id,
        commit=False,
    )
    if not runs:
        raise ConflictError(
            "Workflow did not execute: duplicate event_id or conditions did not match."
        )
    run = runs[0]
    await record_audit_event(
        session,
        action="ai.workflow.test_run",
        entity_type="ai_workflow_run",
        entity_id=str(run.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        outcome="success" if run.status == "succeeded" else "failure",
        metadata={"workflow_id": str(wf.id), "status": run.status},
    )
    await session.commit()
    await session.refresh(run)
    return _run_to_read(run, wf.name)


async def retry_workflow_run(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    run_id: uuid.UUID,
    llm_provider: LLMProvider,
    settings: Settings,
    ip_address: str,
) -> AIWorkflowRunRead:
    run = (
        await session.execute(
            select(AIWorkflowRun).where(
                AIWorkflowRun.id == run_id,
                AIWorkflowRun.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if run is None:
        raise NotFoundError("Workflow run was not found.")
    wf = (
        await session.execute(
            select(AIWorkflowDefinition).where(
                AIWorkflowDefinition.id == run.workflow_id,
                AIWorkflowDefinition.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if wf is None:
        raise NotFoundError("Parent workflow definition was not found.")
    if run.status == "succeeded":
        raise ConflictError("Workflow run already succeeded (retry not needed).")
    if run.attempt_count > wf.retry_limit:
        raise ConflictError(
            f"Retry limit reached ({run.attempt_count}/{wf.retry_limit + 1} attempts)."
        )

    run.attempt_count += 1
    run.status = "retrying"
    try:
        async with session.begin_nested():
            res_list = await _execute_workflow_actions(
                session,
                organization_id=tenant.organization_id,
                actor_user_id=tenant.user_id,
                tenant=tenant,
                wf=wf,
                run=run,
                event_type=run.event_type,
                payload=dict(run.trigger_payload_json or {}),
                llm_provider=llm_provider,
                settings=settings,
            )
        run.status = "succeeded"
        run.action_results_json = res_list
        run.error_message = ""
    except Exception as exc:
        run.status = "failed"
        run.error_message = str(exc)[:1000]
    run.completed_at = datetime.now(UTC)

    await record_audit_event(
        session,
        action="ai.workflow.retry",
        entity_type="ai_workflow_run",
        entity_id=str(run.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        outcome="success" if run.status == "succeeded" else "failure",
        metadata={"attempt_count": run.attempt_count, "status": run.status},
    )
    await session.commit()
    await session.refresh(run)
    return _run_to_read(run, wf.name)


async def suggest_workflow_from_goal(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    goal: str,
    llm_provider: LLMProvider,
    settings: Settings,
) -> AIWorkflowSuggestResponse:
    """Draft a validated workflow definition from natural language using LLM when configured."""
    low = goal.lower()
    fallback_trigger = "deal.won"
    if "lead" in low:
        fallback_trigger = "lead.created"
    elif "invoice" in low and "overdue" in low:
        fallback_trigger = "invoice.overdue"
    elif "invoice" in low:
        fallback_trigger = "invoice.created"
    elif "payment" in low:
        fallback_trigger = "payment.recorded"
    elif "project" in low and "delay" in low:
        fallback_trigger = "project.delayed"
    elif "project" in low:
        fallback_trigger = "project.created"
    elif "milestone" in low:
        fallback_trigger = "milestone.completed"
    elif "task" in low and "overdue" in low:
        fallback_trigger = "task.overdue"
    elif "task" in low:
        fallback_trigger = "task.assigned"

    deterministic_draft = AIWorkflowCreate(
        name=f"Automation for {fallback_trigger}",
        description=f"Structured rule generated for goal: {goal.strip()[:240]}",
        trigger_event=fallback_trigger,
        conditions=[],
        actions=[
            AIWorkflowActionConfig(
                action_type="create_notification",
                config={
                    "title": f"Event triggered: {fallback_trigger}",
                    "body": f"Review event for goal: {goal.strip()[:120]}",
                    "required_permission": "org.read",
                },
            )
        ],
        is_enabled=False,
        retry_limit=2,
    )

    if isinstance(llm_provider, UnconfiguredLLMProvider):
        return AIWorkflowSuggestResponse(
            used_llm=False,
            provider_status="unconfigured",
            explanation=(
                "No LLM provider is configured, so NBOS prepared a safe structured template "
                f"for '{fallback_trigger}' based on keywords. "
                "Review conditions and actions before enabling."
            ),
            draft=deterministic_draft,
        )

    sys_prompt = (
        "You are an NBOS workflow configuration assistant. "
        "Return ONLY valid JSON matching this schema: "
        '{"name": str, "description": str, '
        '"trigger_event": "lead.created|deal.won|invoice.created|invoice.overdue|'
        'payment.recorded|project.created|project.delayed|task.assigned|task.overdue|'
        'milestone.completed", '
        '"conditions": [{"field": str, "op": "eq|neq|contains|gt|gte|lt|lte|in", '
        '"value": any}], '
        '"actions": [{"action_type": "create_task|assign_task|create_notification|'
        'generate_summary|prepare_draft|request_approval", "config": {...}}], '
        '"is_enabled": false, "retry_limit": 2}. Never output executable code.'
    )
    try:
        gw = await invoke_llm_gateway(
            session,
            tenant=tenant,
            llm_provider=llm_provider,
            settings=settings,
            request_type="workflow",
            action_type="ai.workflow.suggest",
            prompt_summary=f"Draft workflow suggestion: {goal[:180]}",
            system_prompt=sys_prompt,
            user_prompt=f"GOAL: {goal.strip()}",
        )
        raw = gw.response.content.strip()
        if "```json" in raw:
            raw = raw.split("```json", 1)[1].split("```", 1)[0].strip()
        elif "```" in raw:
            raw = raw.split("```", 1)[1].split("```", 1)[0].strip()
        parsed = AIWorkflowCreate.model_validate(json.loads(raw))
        return AIWorkflowSuggestResponse(
            used_llm=True,
            provider_status=f"{gw.response.provider}/{gw.response.model}",
            explanation=(
                f"Structured workflow drafted via {gw.response.provider}/{gw.response.model}. "
                "Inspect conditions before saving."
            ),
            draft=parsed,
        )
    except (AppError, json.JSONDecodeError, ValueError):
        return AIWorkflowSuggestResponse(
            used_llm=False,
            provider_status="fallback_after_parse_or_provider_error",
            explanation=(
                "Prepared safe validated starter definition because live suggestion output "
                "could not be parsed cleanly."
            ),
            draft=deterministic_draft,
        )
