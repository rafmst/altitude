#!/usr/bin/env sh
# Stream a transactionally consistent logical backup. Redirect stdout to a protected file.
set -eu
cd "$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
docker compose exec -T db pg_dump --username=altitude --dbname=altitude --no-owner --no-acl
