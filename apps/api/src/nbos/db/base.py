"""SQLAlchemy declarative base, UUID mixin, timestamps, and dialect-safe column types."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import JSON, DateTime, Float, Uuid
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import Dialect
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.types import TypeDecorator


def utc_now() -> datetime:
    return datetime.now(UTC)


class JSONBCompat(TypeDecorator[dict[str, Any]]):
    """Uses native JSONB on PostgreSQL and JSON on SQLite for isolated unit tests."""

    impl = JSON
    cache_ok = True

    def load_dialect_impl(self, dialect: Dialect) -> Any:
        if dialect.name == "postgresql":
            return dialect.type_descriptor(JSONB())
        return dialect.type_descriptor(JSON())


class VectorCompat(TypeDecorator[list[float]]):
    """Uses pgvector Vector(dim) on PostgreSQL and JSON array on isolated SQLite tests."""

    impl = JSON
    cache_ok = True

    def __init__(self, dim: int | None = None) -> None:
        super().__init__()
        self.dim = dim

    def load_dialect_impl(self, dialect: Dialect) -> Any:
        if dialect.name == "postgresql":
            return dialect.type_descriptor(Vector(self.dim))
        return dialect.type_descriptor(JSON())

    class Comparator(TypeDecorator.Comparator[list[float]]):
        """Expose pgvector distance operators through the TypeDecorator wrapper."""

        def l2_distance(self, other: object) -> Any:
            return self.op("<->", return_type=Float)(other)

        def max_inner_product(self, other: object) -> Any:
            return self.op("<#>", return_type=Float)(other)

        def cosine_distance(self, other: object) -> Any:
            return self.op("<=>", return_type=Float)(other)

        def l1_distance(self, other: object) -> Any:
            return self.op("<+>", return_type=Float)(other)

    comparator_factory = Comparator


class Base(DeclarativeBase):
    """Declarative base class for all NBOS ORM models."""


class UUIDPrimaryKeyMixin:
    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        onupdate=utc_now,
        nullable=False,
    )
