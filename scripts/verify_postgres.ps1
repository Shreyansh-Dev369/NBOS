<#
.SYNOPSIS
Reproducible PostgreSQL 16 + pgvector verification runner using Docker Compose.
#>
$ErrorActionPreference = "Stop"

Set-Location (Join-Path $PSScriptRoot "..")

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Error "Docker is not installed or not in PATH. Run this script on a host with Docker Compose."
    exit 1
}

Write-Host "Starting PostgreSQL 16 + pgvector container..."
docker compose -f infra/docker-compose.yml up -d postgres

$dbUrl = "postgresql+asyncpg://nbos:nbos_dev_password_change_me@localhost:5432/nbos"
$env:NBOS_TEST_DATABASE_URL = $dbUrl
$env:DATABASE_URL = $dbUrl

Set-Location "apps/api"
Write-Host "Applying Alembic migrations..."
alembic upgrade head

Write-Host "Running Pytest against live PostgreSQL + pgvector..."
pytest -v
