"""Authentication, refresh token rotation, CSRF checks, and rate limiting tests."""

from __future__ import annotations

from httpx import AsyncClient

from nbos.core.config import Settings
from nbos.core.rate_limit import rate_limiter


async def test_auth_lifecycle_and_refresh_rotation(client: AsyncClient) -> None:
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "alice@example.com",
            "full_name": "Alice Founder",
            "password": "ValidPassword123",
        },
    )
    assert reg.status_code == 201
    data = reg.json()
    access1 = data["access_token"]
    refresh1 = data["refresh_token"]

    me = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {access1}"})
    assert me.status_code == 200
    assert me.json()["user"]["email"] == "alice@example.com"

    # Refresh rotates token
    ref = await client.post("/api/v1/auth/refresh", json={"refresh_token": refresh1})
    assert ref.status_code == 200
    access2 = ref.json()["access_token"]
    refresh2 = ref.json()["refresh_token"]
    assert refresh2 != refresh1

    # Replaying rotated old refresh token fails
    replay = await client.post("/api/v1/auth/refresh", json={"refresh_token": refresh1})
    assert replay.status_code == 401

    # Logout revokes session and invalidates current access token
    logout = await client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {access2}"},
    )
    assert logout.status_code == 204

    me_after = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {access2}"},
    )
    assert me_after.status_code == 401


async def test_cookie_auth_enforces_csrf_token_on_mutations(client: AsyncClient) -> None:
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "csrf@example.com",
            "full_name": "Cookie User",
            "password": "ValidPassword123",
        },
    )
    assert reg.status_code == 201
    csrf_cookie = client.cookies.get("nbos_csrf_token")
    assert csrf_cookie

    # Mutation using cookies WITHOUT X-NBOS-CSRF header must fail
    no_csrf = await client.post(
        "/api/v1/organizations",
        json={"name": "No CSRF Org", "slug": "no-csrf-org"},
    )
    assert no_csrf.status_code == 403

    # Mutation WITH matching X-NBOS-CSRF header succeeds
    with_csrf = await client.post(
        "/api/v1/organizations",
        json={"name": "Valid CSRF Org", "slug": "valid-csrf-org"},
        headers={"X-NBOS-CSRF": csrf_cookie},
    )
    assert with_csrf.status_code == 201


async def test_login_rate_limiter_blocks_excessive_attempts(
    client: AsyncClient, test_settings: Settings
) -> None:
    rate_limiter.reset()
    for i in range(test_settings.rate_limit_login_per_minute):
        resp = await client.post(
            "/api/v1/auth/login",
            json={"email": f"nobody{i}@example.com", "password": "WrongPassword1"},
        )
        assert resp.status_code == 401

    blocked = await client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@example.com", "password": "WrongPassword1"},
    )
    assert blocked.status_code == 429
    assert blocked.headers.get("Retry-After")
