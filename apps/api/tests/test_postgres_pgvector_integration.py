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
from httpx import ASGITransport, AsyncClient
from sqlalchemy import cast, select, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.exc import IntegrityError
from tests.conftest import register_and_create_org

from nbos.ai.providers.base import EmbeddingResponse
from nbos.ai.registry import get_embedding_provider
from nbos.core.config import Settings
from nbos.db.models import AIKnowledgeChunk, CRMLead
from nbos.main import create_app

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
            "content_text": "Confidential SLA target for Tenant B accounts is 24 hours.",
            "required_permission": "ai.use",
        },
        headers=headers_b,
    )
    assert b_doc.status_code == 201, b_doc.text
    assert b_doc.json()["status"] == "indexed"

    app.dependency_overrides[get_embedding_provider] = lambda: _ConfigurableDimEmbedding(
        model_name="embed-8d", dim=8, focus_index=2
    )
    a_doc = await client.post(
        f"/api/v1/organizations/{org_a_id}/ai/knowledge",
        json={
            "title": "Tenant A Operational SLA",
            "content_text": "Enterprise SLA response window for Tenant A incidents is 4 hours.",
            "required_permission": "ai.use",
        },
        headers=headers_a,
    )
    assert a_doc.status_code == 201, a_doc.text
    assert a_doc.json()["status"] == "indexed"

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


async def test_postgres_lifespan_jsonb_savepoints_locking_and_pgvector_indexes(
    client: AsyncClient,
    db_session_factory,
) -> None:
    """Verify PG lifespan startup, JSONB, UUIDs, savepoints, row locking, and HNSW indexes."""
    # 1. Verify full FastAPI lifespan startup + /health & /api/v1/health against PostgreSQL
    pg_cfg = Settings(
        environment="staging",
        database_url=_PG_URL,
        jwt_secret_key="staging-test-secret-key-at-least-thirty-two-chars",
        cookie_secure=True,
        cors_origins=["https://staging.nbos.example"],
    )
    live_app = create_app(pg_cfg)
    async with (
        live_app.router.lifespan_context(live_app),
        AsyncClient(
            transport=ASGITransport(app=live_app), base_url="https://staging.nbos.example"
        ) as ac,
    ):
        h1 = await ac.get("/health")
        h2 = await ac.get("/api/v1/health")
        assert h1.status_code == 200 and h2.status_code == 200
        assert h1.json()["database_connected"] is True
        assert h1.json()["database_dialect"] == "postgresql"

    # 2. Seed org, concurrent lead conversion (with_for_update), and production-dim vectors
    org = await register_and_create_org(
        client,
        email="pg-ops@nbos.io",
        full_name="PG Ops Owner",
        org_name="PG Ops Corp",
        org_slug="pg-ops-corp",
        enabled_modules=["crm", "erp_core", "projects", "tasks", "finance", "ai_assistant"],
    )
    org_id = str(org["organization"]["id"])  # type: ignore[index]
    headers: dict[str, str] = org["headers"]  # type: ignore[assignment]

    lead = (
        await client.post(
            f"/api/v1/organizations/{org_id}/crm/leads",
            json={
                "full_name": "Marina Lockcheck",
                "email": "marina@lockcheck.example",
                "company_name": "Lockcheck Systems",
                "source": "inbound",
            },
            headers=headers,
        )
    ).json()

    c1, c2 = await asyncio.gather(
        client.post(
            f"/api/v1/organizations/{org_id}/crm/leads/{lead['id']}/convert",
            json={"create_deal": True, "deal_title": "Lockcheck Rollout"},
            headers=headers,
        ),
        client.post(
            f"/api/v1/organizations/{org_id}/crm/leads/{lead['id']}/convert",
            json={"create_deal": True, "deal_title": "Lockcheck Rollout"},
            headers=headers,
        ),
    )
    assert c1.status_code == 200 and c2.status_code == 200
    assert c1.json()["erp_customer_id"] == c2.json()["erp_customer_id"]
    assert sorted([c1.json()["already_converted"], c2.json()["already_converted"]]) == [False, True]

    # 3. Store mixed production dimensions (768d, 1536d, 3072d) & retrieve via pgvector_hybrid
    app = client._transport.app  # type: ignore[attr-defined]
    for model_name, dim in (("gemini-768", 768), ("openai-1536", 1536), ("gemini-3072", 3072)):
        app.dependency_overrides[get_embedding_provider] = lambda m=model_name, d=dim: (
            _ConfigurableDimEmbedding(model_name=m, dim=d, focus_index=5)
        )
        up = await client.post(
            f"/api/v1/organizations/{org_id}/ai/knowledge",
            json={
                "title": f"PG Spec {dim}d",
                "content_text": f"PostgreSQL vector benchmark document for {dim} dimensions.",
                "required_permission": "ai.use",
            },
            headers=headers,
        )
        assert up.status_code == 201, up.text
        assert up.json()["embedding_dim"] == dim

    # Query with 1536d -> must only match 1536d chunks without dimension errors
    app.dependency_overrides[get_embedding_provider] = lambda: _ConfigurableDimEmbedding(
        model_name="openai-1536", dim=1536, focus_index=5
    )
    diag = await client.post(
        f"/api/v1/organizations/{org_id}/ai/rag/search/diagnostics",
        json={"query": "PostgreSQL vector benchmark 1536 dimensions", "top_k": 5},
        headers=headers,
    )
    assert diag.status_code == 200, diag.text
    assert diag.json()["diagnostics"]["mode"] == "pgvector_hybrid"
    assert len(diag.json()["chunks"]) == 1
    assert diag.json()["chunks"][0]["document_title"] == "PG Spec 1536d"

    # 4. PostgreSQL JSONB operator, savepoint recovery, rollback, & HNSW expression index
    async with db_session_factory() as session:
        jsonb_hit = (
            await session.execute(
                select(AIKnowledgeChunk).where(
                    AIKnowledgeChunk.organization_id == uuid.UUID(org_id),
                    AIKnowledgeChunk.embedding_dim == 1536,
                    cast(AIKnowledgeChunk.metadata_json, JSONB).contains({"heading": ""}),
                )
            )
        ).scalars().first()
        assert jsonb_hit is not None
        assert isinstance(jsonb_hit.id, uuid.UUID)

        # Savepoint recovers from unique constraint violation without poisoning outer transaction
        try:
            async with session.begin_nested():
                session.add(
                    CRMLead(
                        organization_id=uuid.uuid4(),  # invalid FK triggers IntegrityError
                        full_name="Invalid FK Savepoint Test",
                    )
                )
                await session.flush()
        except IntegrityError:
            pass

        # Outer session remains usable after nested savepoint rollback
        still_alive = (await session.execute(text("SELECT 1"))).scalar_one()
        assert still_alive == 1

        # Verify pgvector partial expression HNSW index compatibility for typed cast
        await session.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_pg_test_hnsw_1536 "
                "ON ai_knowledge_chunks USING hnsw ((embedding::vector(1536)) vector_cosine_ops) "
                "WHERE embedding_dim = 1536"
            )
        )
        await session.execute(text("DROP INDEX IF EXISTS ix_pg_test_hnsw_1536"))
        await session.commit()
