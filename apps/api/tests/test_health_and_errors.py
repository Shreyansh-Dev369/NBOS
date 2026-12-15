"""Health checks, security response headers, and structured error envelope tests."""

from __future__ import annotations

from httpx import AsyncClient


async def test_health_endpoint_reports_live_db(client: AsyncClient) -> None:
    resp = await client.get("/api/v1/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["database_connected"] is True
    assert resp.headers.get("X-Content-Type-Options") == "nosniff"
    assert resp.headers.get("X-Frame-Options") == "DENY"
    assert resp.headers.get("X-Request-ID")


async def test_validation_error_uses_structured_envelope(client: AsyncClient) -> None:
    resp = await client.post(
        "/api/v1/auth/register",
        json={"email": "not-an-email", "full_name": "A", "password": "short"},
    )
    assert resp.status_code == 422
    body = resp.json()
    assert body["error"]["code"] == "request_validation_error"
    assert body["error"]["request_id"]
    assert "fields" in body["error"]["details"]
