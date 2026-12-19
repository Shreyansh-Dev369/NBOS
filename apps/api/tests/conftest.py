"""Pytest fixtures for isolated API/DB tests and optional PostgreSQL CI verification."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.core.config import Settings, get_settings
from nbos.core.rate_limit import rate_limiter
from nbos.db.models import Base
from nbos.db.session import create_engine_and_sessionmaker, get_db_session
from nbos.main import create_app


@pytest.fixture
def test_settings() -> Settings:
    pg_url = os.getenv("NBOS_TEST_DATABASE_URL", "").strip()
    db_url = pg_url or "sqlite+aiosqlite:///:memory:"
    return Settings(
        environment="test",
        database_url=db_url,
        jwt_secret_key="test-secret-key-with-more-than-thirty-two-characters",
        cookie_secure=False,
        rate_limit_enabled=True,
        rate_limit_login_per_minute=20,
        rate_limit_api_per_minute=500,
        llm_provider="none",
        llm_api_key="",
        embedding_provider="none",
        embedding_api_key="",
    )


@pytest.fixture
async def db_session_factory(test_settings: Settings):
    engine, factory = create_engine_and_sessionmaker(test_settings.database_url)
    async with engine.begin() as conn:
        if test_settings.database_url.startswith("postgresql"):
            await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    yield factory
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


@pytest.fixture
async def client(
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

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://testserver",
    ) as ac:
        yield ac


async def register_and_create_org(
    client: AsyncClient,
    *,
    email: str,
    full_name: str,
    password: str = "StrongPass123!",
    org_name: str,
    org_slug: str,
    enabled_modules: list[str] | None = None,
) -> dict[str, object]:
    reg_resp = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": full_name, "password": password},
    )
    assert reg_resp.status_code == 201, reg_resp.text
    reg_data = reg_resp.json()
    token = reg_data["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    org_payload: dict[str, object] = {
        "name": org_name,
        "slug": org_slug,
        "industry": "Technology",
        "timezone": "UTC",
        "currency": "USD",
    }
    if enabled_modules is not None:
        org_payload["enabled_modules"] = enabled_modules

    org_resp = await client.post("/api/v1/organizations", json=org_payload, headers=headers)
    assert org_resp.status_code == 201, org_resp.text
    return {
        "user": reg_data["user"],
        "access_token": token,
        "refresh_token": reg_data["refresh_token"],
        "headers": headers,
        "organization": org_resp.json(),
    }
