"""Structured JSON logging and per-request correlation context."""

from __future__ import annotations

import json
import logging
import uuid
from contextvars import ContextVar
from datetime import UTC, datetime
from typing import Any

request_id_var: ContextVar[str] = ContextVar("nbos_request_id", default="")
tenant_id_var: ContextVar[str] = ContextVar("nbos_tenant_id", default="")
actor_id_var: ContextVar[str] = ContextVar("nbos_actor_id", default="")


def get_request_id() -> str:
    return request_id_var.get() or str(uuid.uuid4())


class JsonLogFormatter(logging.Formatter):
    """Emit structured JSON log lines with correlation context."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if req_id := request_id_var.get():
            payload["request_id"] = req_id
        if tenant_id := tenant_id_var.get():
            payload["tenant_id"] = tenant_id
        if actor_id := actor_id_var.get():
            payload["actor_id"] = actor_id
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str)


def configure_logging(level: str = "INFO") -> None:
    """Configure root logger for structured JSON output."""
    handler = logging.StreamHandler()
    handler.setFormatter(JsonLogFormatter())

    root_logger = logging.getLogger()
    root_logger.handlers.clear()
    root_logger.addHandler(handler)
    root_logger.setLevel(getattr(logging, level.upper(), logging.INFO))
