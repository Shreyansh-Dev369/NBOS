"""Validate NBOS environment configuration before starting services or CI jobs."""

from __future__ import annotations

import os
import sys


def validate_env() -> list[str]:
    errors: list[str] = []
    env = os.getenv("ENVIRONMENT", "development").lower()
    db_url = os.getenv("DATABASE_URL", "")
    jwt_secret = os.getenv("JWT_SECRET_KEY", "")
    llm_provider = os.getenv("LLM_PROVIDER", "none").lower()
    llm_api_key = os.getenv("LLM_API_KEY", "")

    if not db_url:
        errors.append("DATABASE_URL is required.")
    elif env in {"staging", "production"} and not db_url.startswith("postgresql"):
        errors.append("Staging/production DATABASE_URL must use PostgreSQL.")

    if env in {"staging", "production"}:
        if not jwt_secret or "dev-only" in jwt_secret or len(jwt_secret) < 32:
            errors.append(
                "JWT_SECRET_KEY must be a non-default secret of at least 32 characters in staging/production."
            )

    if llm_provider not in {"none", "gemini", "openai"}:
        errors.append(f"Unsupported LLM_PROVIDER={llm_provider!r}. Expected none|gemini|openai.")
    if llm_provider in {"gemini", "openai"} and not llm_api_key:
        errors.append(f"LLM_PROVIDER={llm_provider!r} requires LLM_API_KEY to be set.")

    return errors


if __name__ == "__main__":
    issues = validate_env()
    if issues:
        for issue in issues:
            print(f"[ENV ERROR] {issue}", file=sys.stderr)
        sys.exit(1)
    print("NBOS environment configuration is valid.")
