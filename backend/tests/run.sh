#!/usr/bin/env bash
# All database writes are confined to an ephemeral test Compose project.
set -euo pipefail
BACKEND_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE=(docker compose -p altitude-api-tests -f "$BACKEND_DIR/tests/compose.yaml")
for tool in docker go php; do command -v "$tool" >/dev/null || { echo "Missing test tool: $tool" >&2; exit 1; }; done
php -r 'if (!extension_loaded("pdo_pgsql")) { fwrite(STDERR,"Tests need PHP PDO PostgreSQL.\n"); exit(1); }'
cleanup() { "${COMPOSE[@]}" down --volumes; }
trap cleanup EXIT
"${COMPOSE[@]}" up -d --build --wait
export TEST_DATABASE_URL="postgres://altitude:altitude_test_only@127.0.0.1:${API_TEST_DB_PORT:-15432}/altitude_test?sslmode=disable"
export TEST_POSTGRES_DSN="pgsql:host=127.0.0.1;port=${API_TEST_DB_PORT:-15432};dbname=altitude_test"
export TEST_POSTGRES_USER=altitude TEST_POSTGRES_PASSWORD=altitude_test_only
export TEST_API_URL="http://127.0.0.1:${API_TEST_PORT:-18080}/api"
cd "$BACKEND_DIR"
go test -race ./...
go vet ./...
php tests/contract.php
