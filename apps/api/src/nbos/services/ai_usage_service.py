"""Tenant-scoped AI usage accounting, cost telemetry, and quota enforcement."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from nbos.ai.registry import estimate_cost_usd
from nbos.core.errors import QuotaExceededError
from nbos.db.models import AIExecutionRecord, AIModelConfig, AITenantPolicy, User
from nbos.db.repository import TenantContext
from nbos.schemas.ai import (
    AITenantPolicyRead,
    AITenantPolicyUpdate,
    AIUsageBreakdown,
    AIUsageDailyPoint,
    AIUsageSummaryRead,
)
from nbos.services.audit_service import record_audit_event


async def get_tenant_ai_policy(
    session: AsyncSession, *, organization_id: uuid.UUID
) -> AITenantPolicy | None:
    return (
        await session.execute(
            select(AITenantPolicy).where(AITenantPolicy.organization_id == organization_id)
        )
    ).scalar_one_or_none()


async def _record_quota_block(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    actor_user_id: uuid.UUID,
    action_type: str,
    prompt_summary: str,
) -> None:
    """Persist quota rejection telemetry without committing active outer PostgreSQL transactions."""
    bind = session.get_bind()
    if bind.dialect.name == "postgresql" and isinstance(bind, Engine):
        async with AsyncSession(bind=AsyncEngine(bind), expire_on_commit=False) as isolated:
            await record_ai_execution(
                isolated,
                organization_id=organization_id,
                actor_user_id=actor_user_id,
                provider="policy",
                model="quota",
                request_type="quota_check",
                action_type=action_type,
                prompt_summary=prompt_summary,
                status="blocked_quota",
                error_code="ai_quota_exceeded",
            )
            await isolated.commit()
        return

    await record_ai_execution(
        session,
        organization_id=organization_id,
        actor_user_id=actor_user_id,
        provider="policy",
        model="quota",
        request_type="quota_check",
        action_type=action_type,
        prompt_summary=prompt_summary,
        status="blocked_quota",
        error_code="ai_quota_exceeded",
    )
    if not session.in_nested_transaction():
        await session.commit()


async def enforce_tenant_ai_quota(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    actor_user_id: uuid.UUID,
) -> None:
    policy = await get_tenant_ai_policy(session, organization_id=organization_id)
    if policy is None:
        return

    now = datetime.now(UTC)
    if policy.daily_request_limit is not None:
        cutoff = now - timedelta(hours=24)
        daily_count = int(
            (
                await session.execute(
                    select(func.count(AIExecutionRecord.id)).where(
                        AIExecutionRecord.organization_id == organization_id,
                        AIExecutionRecord.created_at >= cutoff,
                        AIExecutionRecord.status != "blocked_quota",
                    )
                )
            ).scalar_one()
        )
        if daily_count >= policy.daily_request_limit:
            await _record_quota_block(
                session,
                organization_id=organization_id,
                actor_user_id=actor_user_id,
                action_type="quota.daily_limit",
                prompt_summary="Blocked request exceeding 24h limit",
            )
            raise QuotaExceededError(
                f"Daily AI request limit ({policy.daily_request_limit}) reached for organization.",
                details={"daily_request_limit": policy.daily_request_limit, "used": daily_count},
            )

    if policy.monthly_token_limit is not None:
        month_start = datetime(now.year, now.month, 1, tzinfo=UTC)
        month_tokens = int(
            (
                await session.execute(
                    select(func.coalesce(func.sum(AIExecutionRecord.total_tokens), 0)).where(
                        AIExecutionRecord.organization_id == organization_id,
                        AIExecutionRecord.created_at >= month_start,
                    )
                )
            ).scalar_one()
        )
        if month_tokens >= policy.monthly_token_limit:
            await _record_quota_block(
                session,
                organization_id=organization_id,
                actor_user_id=actor_user_id,
                action_type="quota.monthly_tokens",
                prompt_summary="Blocked request exceeding monthly token budget",
            )
            raise QuotaExceededError(
                f"Monthly AI token limit ({policy.monthly_token_limit}) reached for organization.",
                details={"monthly_token_limit": policy.monthly_token_limit, "used": month_tokens},
            )


async def record_ai_execution(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    actor_user_id: uuid.UUID | None,
    provider: str,
    model: str,
    request_type: str,
    action_type: str,
    prompt_summary: str,
    status: str,
    approval_status: str = "not_required",
    input_tokens: int = 0,
    output_tokens: int = 0,
    total_tokens: int | None = None,
    latency_ms: int = 0,
    error_code: str = "",
    correlation_id: str = "",
    agent_code: str = "",
    workflow_run_id: uuid.UUID | None = None,
    metadata: dict[str, Any] | None = None,
) -> AIExecutionRecord:
    resolved_total = (
        total_tokens if total_tokens is not None else (input_tokens + output_tokens)
    )
    computed_cost = estimate_cost_usd(
        model=model, input_tokens=input_tokens, output_tokens=output_tokens
    )
    cost_known = computed_cost is not None
    if computed_cost is None and (input_tokens > 0 or output_tokens > 0):
        cfg = (
            await session.execute(
                select(AIModelConfig).where(
                    AIModelConfig.organization_id == organization_id,
                    AIModelConfig.model_id == model,
                    AIModelConfig.cost_known.is_(True),
                )
            )
        ).scalar_one_or_none()
        if cfg is not None:
            in_r = cfg.input_cost_per_1m or Decimal("0")
            out_r = cfg.output_cost_per_1m or Decimal("0")
            computed_cost = (
                (Decimal(input_tokens) * in_r / Decimal("1000000"))
                + (Decimal(output_tokens) * out_r / Decimal("1000000"))
            )
            cost_known = True

    cost = computed_cost or Decimal("0.000000")
    rec = AIExecutionRecord(
        organization_id=organization_id,
        actor_user_id=actor_user_id,
        provider=provider[:48],
        model=model[:120],
        request_type=request_type[:48],
        action_type=action_type[:64],
        prompt_summary=prompt_summary[:295],
        approval_status=approval_status[:32],
        status=status[:32],
        input_tokens=max(0, input_tokens),
        output_tokens=max(0, output_tokens),
        total_tokens=max(0, resolved_total),
        estimated_cost_usd=cost,
        cost_known=cost_known,
        correlation_id=correlation_id[:64],
        agent_code=agent_code[:64],
        workflow_run_id=workflow_run_id,
        error_code=error_code[:64],
        latency_ms=max(0, latency_ms),
        metadata_json=metadata or {},
    )
    session.add(rec)
    await session.flush()
    return rec


async def update_tenant_ai_policy(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: AITenantPolicyUpdate,
    ip_address: str,
) -> AITenantPolicyRead:
    policy = await get_tenant_ai_policy(session, organization_id=tenant.organization_id)
    if policy is None:
        policy = AITenantPolicy(
            organization_id=tenant.organization_id,
            daily_request_limit=payload.daily_request_limit,
            monthly_token_limit=payload.monthly_token_limit,
            updated_by_user_id=tenant.user_id,
        )
        session.add(policy)
    else:
        policy.daily_request_limit = payload.daily_request_limit
        policy.monthly_token_limit = payload.monthly_token_limit
        policy.updated_by_user_id = tenant.user_id
    await session.flush()

    await record_audit_event(
        session,
        action="ai.policy.update",
        entity_type="ai_tenant_policy",
        entity_id=str(policy.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "daily_request_limit": policy.daily_request_limit,
            "monthly_token_limit": policy.monthly_token_limit,
        },
    )
    await session.commit()
    await session.refresh(policy)
    return AITenantPolicyRead(
        daily_request_limit=policy.daily_request_limit,
        monthly_token_limit=policy.monthly_token_limit,
        updated_at=policy.updated_at,
    )


async def get_ai_usage_summary(
    session: AsyncSession, *, tenant: TenantContext, days: int = 30
) -> AIUsageSummaryRead:
    now = datetime.now(UTC)
    window_start = now - timedelta(days=days)
    cutoff_24h = now - timedelta(hours=24)
    month_start = datetime(now.year, now.month, 1, tzinfo=UTC)

    records = (
        await session.execute(
            select(AIExecutionRecord)
            .where(
                AIExecutionRecord.organization_id == tenant.organization_id,
                AIExecutionRecord.created_at >= window_start,
            )
            .order_by(AIExecutionRecord.created_at.asc())
        )
    ).scalars().all()

    total_requests = len(records)
    successful = sum(1 for r in records if r.status == "success")
    failed = sum(1 for r in records if r.status != "success")
    failure_rate = round((failed / total_requests) * 100, 2) if total_requests > 0 else 0.0
    in_tokens = sum(r.input_tokens for r in records)
    out_tokens = sum(r.output_tokens for r in records)
    tot_tokens = sum(r.total_tokens for r in records)
    tot_cost = sum((r.estimated_cost_usd for r in records), Decimal("0.000000"))

    def _group(attr: str) -> list[AIUsageBreakdown]:
        buckets: dict[str, dict[str, Any]] = {}
        for r in records:
            key = str(getattr(r, attr) or "unknown")
            b = buckets.setdefault(
                key,
                {
                    "requests": 0,
                    "total_tokens": 0,
                    "failed": 0,
                    "cost": Decimal("0.000000"),
                },
            )
            b["requests"] += 1
            b["total_tokens"] += r.total_tokens
            if r.status != "success":
                b["failed"] += 1
            b["cost"] += r.estimated_cost_usd
        return [
            AIUsageBreakdown(
                key=k,
                requests=v["requests"],
                total_tokens=v["total_tokens"],
                failed_requests=v["failed"],
                estimated_cost_usd=v["cost"],
            )
            for k, v in sorted(buckets.items(), key=lambda kv: kv[1]["requests"], reverse=True)
        ]

    daily_map: dict[str, dict[str, int]] = {}
    for r in records:
        day_key = r.created_at.strftime("%Y-%m-%d")
        d = daily_map.setdefault(day_key, {"requests": 0, "total_tokens": 0})
        d["requests"] += 1
        d["total_tokens"] += r.total_tokens

    daily_series = [
        AIUsageDailyPoint(date=k, requests=v["requests"], total_tokens=v["total_tokens"])
        for k, v in sorted(daily_map.items())
    ]

    current_24h = int(
        (
            await session.execute(
                select(func.count(AIExecutionRecord.id)).where(
                    AIExecutionRecord.organization_id == tenant.organization_id,
                    AIExecutionRecord.created_at >= cutoff_24h,
                    AIExecutionRecord.status != "blocked_quota",
                )
            )
        ).scalar_one()
    )
    current_month_tokens = int(
        (
            await session.execute(
                select(func.coalesce(func.sum(AIExecutionRecord.total_tokens), 0)).where(
                    AIExecutionRecord.organization_id == tenant.organization_id,
                    AIExecutionRecord.created_at >= month_start,
                )
            )
        ).scalar_one()
    )

    policy = await get_tenant_ai_policy(session, organization_id=tenant.organization_id)
    policy_read = AITenantPolicyRead(
        daily_request_limit=policy.daily_request_limit if policy else None,
        monthly_token_limit=policy.monthly_token_limit if policy else None,
        updated_at=policy.updated_at if policy else None,
    )

    actor_ids = {r.actor_user_id for r in records if r.actor_user_id is not None}
    user_labels: dict[uuid.UUID, str] = {}
    if actor_ids:
        users = (
            await session.execute(select(User).where(User.id.in_(actor_ids)))
        ).scalars().all()
        user_labels = {u.id: u.full_name or u.email for u in users}

    user_buckets: dict[str, dict[str, Any]] = {}
    for r in records:
        u_key = (
            user_labels.get(r.actor_user_id, str(r.actor_user_id))
            if r.actor_user_id
            else "system_automation"
        )
        ub = user_buckets.setdefault(
            u_key,
            {"requests": 0, "total_tokens": 0, "failed": 0, "cost": Decimal("0.000000")},
        )
        ub["requests"] += 1
        ub["total_tokens"] += r.total_tokens
        if r.status != "success":
            ub["failed"] += 1
        ub["cost"] += r.estimated_cost_usd
    by_user = [
        AIUsageBreakdown(
            key=k,
            requests=v["requests"],
            total_tokens=v["total_tokens"],
            failed_requests=v["failed"],
            estimated_cost_usd=v["cost"],
        )
        for k, v in sorted(user_buckets.items(), key=lambda kv: kv[1]["requests"], reverse=True)
    ]
    embedding_requests = sum(1 for r in records if r.request_type == "embedding")
    embedding_tokens = sum(r.total_tokens for r in records if r.request_type == "embedding")
    cost_known_requests = sum(1 for r in records if r.cost_known)

    return AIUsageSummaryRead(
        days=days,
        total_requests=total_requests,
        successful_requests=successful,
        failed_requests=failed,
        failure_rate_percent=failure_rate,
        total_input_tokens=in_tokens,
        total_output_tokens=out_tokens,
        total_tokens=tot_tokens,
        total_estimated_cost_usd=tot_cost,
        embedding_requests=embedding_requests,
        embedding_tokens=embedding_tokens,
        cost_known_requests=cost_known_requests,
        current_24h_requests=current_24h,
        current_month_tokens=current_month_tokens,
        policy=policy_read,
        by_provider=_group("provider"),
        by_feature=_group("request_type"),
        by_user=by_user,
        daily_series=daily_series,
    )
