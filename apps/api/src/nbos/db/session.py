"""Async SQLAlchemy engine, session factory, and database health inspection."""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import StaticPool

from nbos.core.config import Settings, get_settings

_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


def create_engine_and_sessionmaker(
    database_url: str,
    *,
    echo: bool = False,
) -> tuple[AsyncEngine, async_sessionmaker[AsyncSession]]:
    connect_args: dict[str, Any] = {}
    engine_kwargs: dict[str, Any] = {
        "echo": echo,
        "pool_pre_ping": True,
    }
    if database_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
        if ":memory:" in database_url:
            engine_kwargs["poolclass"] = StaticPool
            engine_kwargs["pool_pre_ping"] = False
    engine = create_async_engine(
        database_url,
        connect_args=connect_args,
        **engine_kwargs,
    )
    factory = async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
    return engine, factory


def init_db_engine(settings: Settings | None = None) -> None:
    global _engine, _session_factory
    cfg = settings or get_settings()
    _engine, _session_factory = create_engine_and_sessionmaker(
        cfg.database_url,
        echo=cfg.database_echo,
    )


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    if _session_factory is None:
        init_db_engine()
    if _session_factory is None:
        raise RuntimeError("Database session factory failed to initialize.")
    return _session_factory


async def dispose_db_engine() -> None:
    global _engine, _session_factory
    if _engine is not None:
        await _engine.dispose()
        _engine = None
        _session_factory = None


async def get_db_session() -> AsyncIterator[AsyncSession]:
    factory = get_session_factory()
    async with factory() as session:
        yield session


async def check_database_health(session: AsyncSession) -> tuple[bool, str]:
    """Execute a live SELECT 1 check and report database dialect readiness."""
    try:
        await session.execute(text("SELECT 1"))
        dialect_name = session.bind.dialect.name if session.bind is not None else "unknown"
        return True, dialect_name
    except Exception:
        return False, "unreachable"
