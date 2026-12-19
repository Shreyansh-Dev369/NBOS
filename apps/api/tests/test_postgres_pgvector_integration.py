"""Live PostgreSQL 16 + pgvector integration and concurrency tests.

Executed automatically in CI (`pgvector/pgvector:pg16` service) or locally when
`NBOS_TEST_DATABASE_URL` points to a PostgreSQL database.
"""

from __future__ import annotations

import asyncio
import os
import uuid
from datetime import date, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from tests.conftest import register_and_create_org

from nbos.ai.providers.base import EmbeddingResponse
from nbos.ai.registry import get_embedding_provider

_PG_URL = os.getenv("NBOS_TEST_DATABASE_URL", "").strip()
pytestmark = pytest.mark.skipif(
    not _PG_URL.startswith("postgresql"),
    reason="PostgreSQL 16 + pgvector runtime not configured via NBOS_TEST_DATABASE_URL.",
)


class _ConfigurableDimEmbedding:
    """Embedding double supporting variable dimensions to test untyped pgvector Vector column."""

    provider_name = "pg-test-embed"

    def __init__(self, *, model_name: str, dim: int, focus_index: int) -> None:
        self.model_name = model_name
        self._dim = dim
        self._focus_index = focus_index % dim

    async def embed(self, *, texts: list[str]) -> EmbeddingResponse:
        vecs: list[list[float]] = []
        for _t in texts:
            v = [0.01] * self._dim
            v[self._focus_index] = 1.0
            vecs.append(v)
        return EmbeddingResponse(
            provider=self.provider_name,
            model=self.model_name,
            vectors=vecs,
            dimension=self._dim,
            total_tokens=max(4, len(texts) * 6),
        )


async def test_postgres_pgvector_multidim_isolation_and_concurrency(
    client: AsyncClient,
    db_session_factory,
) -> None:
    """Verify pgvector extension, mixed vector dimensions, FTS+cosine retrieval, and concurrency."""
    async with db_session_factory() as session:
        await session.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await session.commit()
        ext_ver = (
            await session.execute(
                text("SELECT extversion FROM pg_extension WHERE extname = 'vector'")
            )
        ).scalar_one_or_none()
        assert ext_ver is not None

    org_a = await register_and_create_org(
        client,
        email="pg-a@nbos.io",
        full_name="PG Tenant A",
        org_name="PG Corp A",
        org_slug="pg-corp-a",
        enabled_modules=["erp_core", "finance", "tasks", "ai_assistant"],
    )
    org_b = await register_and_create_org(
        client,
        email="pg-b@nbos.io",
        full_name="PG Tenant B",
        org_name="PG Corp B",
        org_slug="pg-corp-b",
        enabled_modules=["ai_assistant"],
    )
    org_a_id = str(org_a["organization"]["id"])  # type: ignore[index]
    org_b_id = str(org_b["organization"]["id"])  # type: ignore[index]
    headers_a: dict[str, str] = org_a["headers"]  # type: ignore[assignment]
    headers_b: dict[str, str] = org_b["headers"]  # type: ignore[assignment]

    app = client._transport.app  # type: ignore[attr-defined]

    # Insert 4-dim vectors into Org B AND 8-dim vectors into Org A -> must never raise dim mismatch
    app.dependency_overrides[get_embedding_provider] = lambda: _ConfigurableDimEmbedding(
        model_name="embed-4d", dim=4, focus_index=1
    )
    b_doc = await client.post(
        f"/api/v1/organizations/{org_b_id}/ai/knowledge",
        json={
            "title": "Tenant B Secret Reserve Policy",
            "content": "Confidential SLA target for Tenant B accounts is 24 hours.",
            "required_permission": "ai.use",
        },
        headers=headers_b,
    )
    assert b_doc.status_code == 201, b_doc.text

    app.dependency_overrides[get_embedding_provider] = lambda: _ConfigurableDimEmbedding(
        model_name="embed-8d", dim=8, focus_index=2
    )
    a_doc = await client.post(
        f"/api/v1/organizations/{org_a_id}/ai/knowledge",
        json={
            "title": "Tenant A Operational SLA",
            "content": "Enterprise SLA response window for Tenant A incidents is 4 hours.",
            "required_permission": "ai.use",
        },
        headers=headers_a,
    )
    assert a_doc.status_code == 201, a_doc.text

    # Hybrid pgvector `<=>` + tsvector retrieval succeeds despite mixed 4d & 8d rows in table
    diag = await client.post(
        f"/api/v1/organizations/{org_a_id}/ai/rag/search/diagnostics",
        json={"query": "SLA response window", "top_k": 5},
        headers=headers_a,
    )
    assert diag.status_code == 200, diag.text
    payload = diag.json()
    assert payload["diagnostics"]["mode"] == "pgvector_hybrid"
    returned_ids = {c["source_id"] for c in payload["chunks"]}
    assert a_doc.json()["id"] in returned_ids
    assert b_doc.json()["id"] not in returned_ids

    # Concurrent PostgreSQL invoice creation allocates distinct invoice numbers cleanly
    cust = (
        await client.post(
            f"/api/v1/organizations/{org_a_id}/erp/customers",
            json={"name": "PG Concurrent Customer"},
            headers=headers_a,
        )
    ).json()
    inv_req = {
        "customer_id": cust["id"],
        "issue_date": date.today().isoformat(),
        "due_date": (date.today() + timedelta(days=30)).isoformat(),
        "items": [{"description": "Cloud seat", "quantity": "1.000", "unit_price": "100.00"}],
    }
    inv1, inv2 = await asyncio.gather(
        client.post(
            f"/api/v1/organizations/{org_a_id}/finance/invoices",
            json=inv_req,
            headers=headers_a,
        ),
        client.post(
            f"/api/v1/organizations/{org_a_id}/finance/invoices",
            json=inv_req,
            headers=headers_a,
        ),
    )
    assert inv1.status_code == 201, inv1.text
    assert inv2.status_code == 201, inv2.text
    assert inv1.json()["invoice_number"] != inv2.json()["invoice_number"]

    # Concurrent PostgreSQL approval race strictly allows one execution and rejects replay
    prop = (
        await client.post(
            f"/api/v1/organizations/{org_a_id}/ai/actions",
            json={
                "action_type": "create_task",
                "arguments": {"title": f"PG Race Task {uuid.uuid4().hex[:6]}"},
                "preview_summary": "PG concurrency verification task",
            },
            headers=headers_a,
        )
    ).json()
    ap1, ap2 = await asyncio.gather(
        client.post(
            f"/api/v1/organizations/{org_a_id}/ai/actions/{prop['id']}/approve",
            headers=headers_a,
        ),
        client.post(
            f"/api/v1/organizations/{org_a_id}/ai/actions/{prop['id']}/approve",
            headers=headers_a,
        ),
    )
    assert sorted([ap1.status_code, ap2.status_code]) == [200, 409]
