"""RAG Knowledge Base tests: upload security, PDF/DOCX/MD extraction, pgvector RBAC & deletion."""

from __future__ import annotations

import hashlib
import io
import math
import zipfile
from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession
from tests.conftest import register_and_create_org

from nbos.ai.providers.base import EmbeddingResponse
from nbos.ai.registry import get_embedding_provider
from nbos.core.config import Settings, get_settings
from nbos.core.rate_limit import rate_limiter
from nbos.db.session import get_db_session
from nbos.main import create_app
from nbos.schemas.finance import (
    FinanceInvoiceDetailRead,
    FinanceInvoiceItemRead,
)
from nbos.services.finance_service import render_invoice_pdf_bytes


class DeterministicEmbeddingDouble:
    """Offline 64-dim keyword/trigram embedding double (tests non-1536 vector dimension)."""

    provider_name = "test-embed"
    model_name = "hash-64-v1"

    def _vec(self, text: str) -> list[float]:
        dim = 64
        vec = [0.0] * dim
        words = [w.strip(".,:;!?()[]{}\"'").lower() for w in text.split()]
        for w in words:
            if not w:
                continue
            h = int.from_bytes(hashlib.sha256(w.encode("utf-8")).digest()[:4], "big")
            vec[h % dim] += 1.0
        norm = math.sqrt(sum(v * v for v in vec)) or 1.0
        return [v / norm for v in vec]

    async def embed(self, *, texts: list[str]) -> EmbeddingResponse:
        vecs = [self._vec(t) for t in texts]
        return EmbeddingResponse(
            provider=self.provider_name,
            model=self.model_name,
            vectors=vecs,
            dimension=64,
            total_tokens=sum(max(1, len(t.split())) for t in texts),
        )


def _build_minimal_docx(heading: str, body: str) -> bytes:
    buf = io.BytesIO()
    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body>"
        "<w:p><w:pPr><w:pStyle w:val=\"Heading1\"/></w:pPr>"
        f"<w:r><w:t>{heading}</w:t></w:r></w:p>"
        f"<w:p><w:r><w:t>{body}</w:t></w:r></w:p>"
        "</w:body></w:document>"
    )
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("[Content_Types].xml", "<Types/>")
        zf.writestr("word/document.xml", doc_xml)
    return buf.getvalue()


@pytest.fixture
async def rag_client(
    test_settings: Settings,
    db_session_factory,
) -> AsyncIterator[AsyncClient]:
    rate_limiter.reset()
    app = create_app(test_settings)

    async def _override_session() -> AsyncIterator[AsyncSession]:
        async with db_session_factory() as session:
            yield session

    app.dependency_overrides[get_settings] = lambda: test_settings
    app.dependency_overrides[get_db_session] = _override_session
    app.dependency_overrides[get_embedding_provider] = lambda: DeterministicEmbeddingDouble()

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://testserver",
    ) as ac:
        yield ac


async def test_document_upload_validation_pdf_docx_markdown_and_reprocess(
    client: AsyncClient,
    rag_client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        rag_client,
        email="ragowner@docs.io",
        full_name="RAG Owner",
        org_name="Docs Corp",
        org_slug="docs-corp",
        enabled_modules=["ai_assistant"],
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    headers = org["headers"]  # type: ignore[assignment]

    # 1. Spoofed extension (.pdf containing HTML) must fail magic signature validation
    spoof_pdf = await rag_client.post(
        f"/api/v1/organizations/{org_id}/ai/knowledge/upload",
        files={"file": ("evil.pdf", b"<html><script>alert(1)</script></html>", "application/pdf")},
        headers=headers,  # type: ignore[arg-type]
    )
    assert spoof_pdf.status_code == 422

    # 2. Disallowed extension (.exe) must be rejected
    exe_resp = await rag_client.post(
        f"/api/v1/organizations/{org_id}/ai/knowledge/upload",
        files={"file": ("malware.exe", b"MZbinary", "application/octet-stream")},
        headers=headers,  # type: ignore[arg-type]
    )
    assert exe_resp.status_code == 422

    # 3. Corrupted empty-text PDF produces honest 'failed' document record (never 500)
    bad_pdf = await rag_client.post(
        f"/api/v1/organizations/{org_id}/ai/knowledge/upload",
        files={"file": ("scan.pdf", b"%PDF-1.4\n%%EOF", "application/pdf")},
        headers=headers,  # type: ignore[arg-type]
    )
    assert bad_pdf.status_code == 201
    assert bad_pdf.json()["status"] == "failed"
    assert "No extractable text" in bad_pdf.json()["error_message"]

    # 4. Valid generated PDF extracts page_number=1 and indexes cleanly
    import uuid
    from datetime import UTC, date, datetime
    from decimal import Decimal

    sample_inv = FinanceInvoiceDetailRead(
        id=uuid.uuid4(),
        organization_id=uuid.UUID(str(org_id)),
        invoice_number="INV-9001",
        customer_id=uuid.uuid4(),
        customer_name="Apex Customer",
        erp_sale_id=None,
        issue_date=date(2026, 12, 1),
        due_date=date(2026, 12, 31),
        currency="USD",
        status="issued",
        is_overdue=False,
        subtotal_amount=Decimal("250.00"),
        discount_amount=Decimal("0.00"),
        tax_amount=Decimal("0.00"),
        total_amount=Decimal("250.00"),
        amount_paid=Decimal("0.00"),
        balance_due=Decimal("250.00"),
        notes="",
        created_at=datetime.now(UTC),
        items=[
            FinanceInvoiceItemRead(
                id=uuid.uuid4(),
                product_id=None,
                description="Enterprise Support",
                quantity=Decimal("1.000"),
                unit_price=Decimal("250.00"),
                tax_rate_percent=Decimal("0.00"),
                line_subtotal=Decimal("250.00"),
                line_tax=Decimal("0.00"),
                line_total=Decimal("250.00"),
            )
        ],
        payments=[],
    )
    pdf_bytes = render_invoice_pdf_bytes(sample_inv, "Docs Corp")
    pdf_up = await rag_client.post(
        f"/api/v1/organizations/{org_id}/ai/knowledge/upload",
        files={"file": ("inv-9001.pdf", pdf_bytes, "application/pdf")},
        data={"title": "Invoice 9001 PDF"},
        headers=headers,  # type: ignore[arg-type]
    )
    assert pdf_up.status_code == 201, pdf_up.text
    assert pdf_up.json()["status"] == "indexed"
    assert pdf_up.json()["embedding_dim"] == 64

    # 5. Valid DOCX parses heading & content cleanly
    docx_bytes = _build_minimal_docx(
        "Procurement Standards",
        "All vendor purchases above five thousand dollars require dual approval.",
    )
    docx_up = await rag_client.post(
        f"/api/v1/organizations/{org_id}/ai/knowledge/upload",
        files={
            "file": (
                "procurement.docx",
                docx_bytes,
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert docx_up.status_code == 201
    assert docx_up.json()["status"] == "indexed"
    docx_id = docx_up.json()["id"]

    # 6. Idempotent reprocessing increments version without duplicating chunks
    reproc = await rag_client.post(
        f"/api/v1/organizations/{org_id}/ai/knowledge/{docx_id}/reprocess",
        headers=headers,  # type: ignore[arg-type]
    )
    assert reproc.status_code == 200
    assert reproc.json()["version"] == 2
    detail = (
        await rag_client.get(
            f"/api/v1/organizations/{org_id}/ai/knowledge/{docx_id}",
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    assert len(detail["chunks"]) == reproc.json()["chunk_count"] == 1
    assert detail["chunks"][0]["heading"] == "Procurement Standards"

    # 7. Unconfigured embedding path marks chunked_unembedded instead of crashing
    org_unconf = await register_and_create_org(
        client,
        email="noemb@docs.io",
        full_name="NoEmb",
        org_name="NoEmb Org",
        org_slug="noemb-org",
        enabled_modules=["ai_assistant"],
    )
    md_up = await client.post(
        f"/api/v1/organizations/{org_unconf['organization']['id']}/ai/knowledge/upload",  # type: ignore[index]
        files={"file": ("notes.md", b"# Handbook\nRefund window is 30 days.", "text/markdown")},
        headers=org_unconf["headers"],  # type: ignore[arg-type]
    )
    assert md_up.status_code == 201
    assert md_up.json()["status"] == "chunked_unembedded"
    assert md_up.json()["chunk_count"] == 1


async def test_permission_aware_rag_retrieval_cross_tenant_and_deletion(
    rag_client: AsyncClient,
) -> None:
    org_a = await register_and_create_org(
        rag_client,
        email="ceo@ragsec.io",
        full_name="Sec Owner",
        org_name="Sec Org",
        org_slug="sec-rag-org",
        enabled_modules=["ai_assistant"],
    )
    org_a_id = org_a["organization"]["id"]  # type: ignore[index]
    owner_headers = org_a["headers"]  # type: ignore[assignment]

    # Invite employee lacking finance.read
    roles = (
        await rag_client.get(
            f"/api/v1/organizations/{org_a_id}/roles",
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    emp_role = next(r for r in roles if r["slug"] == "employee")
    inv = (
        await rag_client.post(
            f"/api/v1/organizations/{org_a_id}/invitations",
            json={"email": "staff@ragsec.io", "role_id": emp_role["id"]},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    emp_reg = (
        await rag_client.post(
            "/api/v1/auth/register",
            json={
                "email": "staff@ragsec.io",
                "full_name": "Staff Member",
                "password": "StrongPassword123!",
            },
        )
    ).json()
    emp_headers = {"Authorization": f"Bearer {emp_reg['access_token']}"}
    await rag_client.post(
        "/api/v1/invitations/accept",
        json={"token": inv["invitation_token"]},
        headers=emp_headers,
    )

    # Create restricted collection (finance.read) + public doc + confidential doc
    coll = (
        await rag_client.post(
            f"/api/v1/organizations/{org_a_id}/ai/collections",
            json={
                "name": "Executive Payroll Vault",
                "description": "Finance-restricted HR compensation docs",
                "required_permission": "finance.read",
            },
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()

    conf_up = await rag_client.post(
        f"/api/v1/organizations/{org_a_id}/ai/knowledge/upload",
        files={
            "file": (
                "payroll-policy.md",
                b"# Compensation Policy\nExecutive bonus compensation schedule is confidential.",
                "text/markdown",
            )
        },
        data={
            "title": "Confidential Compensation Policy",
            "collection_id": coll["id"],
            "required_permission": "finance.read",
        },
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert conf_up.status_code == 201
    conf_id = conf_up.json()["id"]

    pub_up = await rag_client.post(
        f"/api/v1/organizations/{org_a_id}/ai/knowledge/upload",
        files={
            "file": (
                "sla-policy.md",
                b"# Customer SLA Policy\nStandard support SLA response time is 4 business hours.",
                "text/markdown",
            )
        },
        data={"title": "Customer SLA Policy", "required_permission": "ai.use"},
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert pub_up.status_code == 201
    pub_id = pub_up.json()["id"]

    # Owner retrieves confidential compensation doc semantically
    owner_hits = (
        await rag_client.post(
            f"/api/v1/organizations/{org_a_id}/ai/rag/search",
            json={"query": "bonus compensation policy", "min_similarity": 0.1},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    assert any(h["source_id"] == conf_id for h in owner_hits)

    # Restricted employee CANNOT retrieve confidential doc via semantic search OR detail
    emp_hits = (
        await rag_client.post(
            f"/api/v1/organizations/{org_a_id}/ai/rag/search",
            json={"query": "bonus compensation policy", "min_similarity": 0.01},
            headers=emp_headers,
        )
    ).json()
    assert all(h["source_id"] != conf_id for h in emp_hits)
    assert (
        await rag_client.get(
            f"/api/v1/organizations/{org_a_id}/ai/knowledge/{conf_id}",
            headers=emp_headers,
        )
    ).status_code == 403

    # Restricted employee CAN retrieve SLA document
    sla_hits = (
        await rag_client.post(
            f"/api/v1/organizations/{org_a_id}/ai/rag/search",
            json={"query": "support SLA response hours", "min_similarity": 0.1},
            headers=emp_headers,
        )
    ).json()
    assert any(h["source_id"] == pub_id for h in sla_hits)

    # Cross-tenant Org B cannot retrieve Org A documents
    org_b = await register_and_create_org(
        rag_client,
        email="intruder@other.io",
        full_name="Other Owner",
        org_name="Other Org",
        org_slug="other-rag-org",
        enabled_modules=["ai_assistant"],
    )
    cross_search = await rag_client.post(
        f"/api/v1/organizations/{org_a_id}/ai/rag/search",
        json={"query": "SLA response hours", "min_similarity": 0.0},
        headers=org_b["headers"],  # type: ignore[arg-type]
    )
    assert cross_search.status_code == 403

    # Owner deletes SLA document -> chunks invalidated immediately
    del_resp = await rag_client.delete(
        f"/api/v1/organizations/{org_a_id}/ai/knowledge/{pub_id}",
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert del_resp.status_code == 204
    after_del = (
        await rag_client.post(
            f"/api/v1/organizations/{org_a_id}/ai/rag/search",
            json={"query": "support SLA response hours", "min_similarity": 0.01},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    assert all(h["source_id"] != pub_id for h in after_del)
