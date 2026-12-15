#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is not installed. Run on a host with Docker Compose or use GitHub Actions CI." >&2
  exit 1
fi

echo "Starting PostgreSQL 16 + pgvector container..."
docker compose -f infra/docker-compose.yml up -d postgres

until docker exec nbos-postgres pg_isready -U nbos -d nbos >/dev/null 2>&1; do
  sleep 1
done

export DATABASE_URL="postgresql+asyncpg://nbos:nbos_dev_password_change_me@localhost:5432/nbos"
export NBOS_TEST_DATABASE_URL="$DATABASE_URL"

cd "$ROOT_DIR/apps/api"
alembic upgrade head
pytest -v
