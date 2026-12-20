"""Application configuration loaded and validated from environment variables."""

from __future__ import annotations

import json
from functools import lru_cache
from typing import Annotated, Any, Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    """Typed, environment-validated configuration for NBOS API."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    environment: Literal["development", "test", "staging", "production"] = "development"
    app_name: str = "NBOS API"
    app_version: str = "1.0.0-foundation"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"

    database_url: str = Field(
        default="postgresql+asyncpg://nbos:nbos_dev_password_change_me@localhost:5432/nbos"
    )
    database_echo: bool = False

    jwt_secret_key: str = Field(
        default="dev-only-insecure-secret-replace-before-production-32chars"
    )
    jwt_algorithm: str = "HS256"
    jwt_access_ttl_minutes: int = 15
    jwt_refresh_ttl_days: int = 14

    cookie_secure: bool = False
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["http://localhost:3000"]
    )
    trust_proxy_headers: bool = False

    rate_limit_enabled: bool = True
    rate_limit_login_per_minute: int = 10
    rate_limit_api_per_minute: int = 120

    llm_provider: Literal["none", "gemini", "openai"] = "none"
    llm_api_key: str = ""
    llm_model: str = "gemini-2.5-flash"
    llm_timeout_seconds: float = 25.0
    llm_max_retries: int = 2

    embedding_provider: Literal["none", "gemini", "openai"] = "none"
    embedding_api_key: str = ""
    embedding_model: str = "gemini-embedding-001"
    embedding_timeout_seconds: float = 25.0
    embedding_max_retries: int = 2

    ai_max_upload_bytes: int = 10 * 1024 * 1024
    ai_rag_chunk_size: int = 1000
    ai_rag_chunk_overlap: int = 180
    ai_rag_top_k: int = 5
    ai_rag_min_similarity: float = 0.20
    ai_chat_rate_limit_per_minute: int = 30

    upload_storage_dir: str = "var/uploads"
    max_document_upload_bytes: int = 5 * 1024 * 1024

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: Any) -> list[str]:
        if isinstance(value, list):
            return [str(v).strip() for v in value if str(v).strip()]
        if isinstance(value, str):
            raw = value.strip()
            if not raw:
                return []
            if raw.startswith("["):
                parsed = json.loads(raw)
                if isinstance(parsed, list):
                    return [str(v).strip() for v in parsed if str(v).strip()]
            return [part.strip() for part in raw.split(",") if part.strip()]
        raise ValueError("CORS_ORIGINS must be a JSON array or comma-separated origin list.")

    @field_validator("jwt_secret_key")
    @classmethod
    def validate_secret_length(cls, value: str) -> str:
        if len(value) < 32:
            raise ValueError("JWT_SECRET_KEY must be at least 32 characters.")
        return value

    def validate_runtime_security(self) -> None:
        """Fail fast on unsafe defaults when running in staging or production."""
        if self.environment in {"staging", "production"}:
            if "dev-only" in self.jwt_secret_key:
                raise RuntimeError(
                    "Refusing to boot in staging/production with the development JWT_SECRET_KEY."
                )
            if not self.database_url.startswith("postgresql"):
                raise RuntimeError(
                    "Staging and production environments require a PostgreSQL DATABASE_URL."
                )
            if not self.cookie_secure:
                raise RuntimeError(
                    "COOKIE_SECURE must be true in staging/production environments."
                )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached validated Settings instance."""
    settings = Settings()
    settings.validate_runtime_security()
    return settings
