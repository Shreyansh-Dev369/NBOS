"""FastAPI application factory, lifecycle, security headers, and logging middleware."""

from __future__ import annotations

import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from nbos.api.dependencies import enforce_api_rate_limit
from nbos.api.v1.router import api_router
from nbos.core.config import Settings, get_settings
from nbos.core.errors import register_exception_handlers
from nbos.core.logging import (
    actor_id_var,
    configure_logging,
    request_id_var,
    tenant_id_var,
)
from nbos.db.session import dispose_db_engine, init_db_engine

logger = logging.getLogger("nbos.http")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings: Settings = app.state.settings
    init_db_engine(settings)
    logger.info("NBOS API started in environment=%s", settings.environment)
    try:
        yield
    finally:
        await dispose_db_engine()
        logger.info("NBOS API shutdown complete")


def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings or get_settings()
    cfg.validate_runtime_security()
    configure_logging(cfg.log_level)

    app = FastAPI(
        title=cfg.app_name,
        version=cfg.app_version,
        docs_url="/docs" if cfg.environment != "production" else None,
        redoc_url="/redoc" if cfg.environment != "production" else None,
        lifespan=lifespan,
        dependencies=[Depends(enforce_api_rate_limit)],
    )
    app.state.settings = cfg

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "X-NBOS-CSRF",
            "X-Request-ID",
        ],
    )

    @app.middleware("http")
    async def request_context_middleware(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        req_id = request.headers.get("x-request-id") or str(uuid.uuid4())
        tok_req = request_id_var.set(req_id)
        tok_ten = tenant_id_var.set("")
        tok_act = actor_id_var.set("")
        started = time.perf_counter()
        try:
            response = await call_next(request)
        finally:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            logger.info(
                "%s %s completed in %dms",
                request.method,
                request.url.path,
                elapsed_ms,
            )
            request_id_var.reset(tok_req)
            tenant_id_var.reset(tok_ten)
            actor_id_var.reset(tok_act)

        response.headers["X-Request-ID"] = req_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        return response

    register_exception_handlers(app)
    app.include_router(api_router)
    return app


app = create_app()
