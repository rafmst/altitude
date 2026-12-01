#!/usr/bin/env bash
# Run on Umbrel; keep live data untouched and back up before any migration.
set -euo pipefail
umask 077
BUNDLE_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$BUNDLE_DIR"
[ "$(id -u)" -eq 0 ] || { echo 'Run on Umbrel with sudo.' >&2; exit 1; }
for tool in docker umbreld python3 flock tar; do command -v "$tool" >/dev/null || { echo "Missing tool: $tool" >&2; exit 1; }; done
registry_dir=${ALTITUDE_REGISTRY_DIR:-$BUNDLE_DIR}
registry_dir="$(cd -- "$registry_dir" && pwd)"
store_path=${STORE_PATH:-/home/umbrel/umbrel/app-stores/getumbrel-umbrel-apps-github-53f74447}
app_data="$(dirname -- "$(dirname -- "$store_path")")/app-data/altitude-private"
[ -f "$app_data/umbrel-app.yml" ] || { echo 'No native Altitude installation found. This command never creates a replacement database.' >&2; exit 1; }
exec 9>"$registry_dir/.altitude-update.lock"
flock -n 9 || { echo 'Another Altitude update is running.' >&2; exit 1; }
state=$(umbreld client apps.state.query --appId altitude-private)
python3 - "$state" <<'PY'
import json, sys
state = json.loads(sys.argv[1]).get('state')
if state != 'ready':
    raise SystemExit('Altitude must be ready before updating. Resolve its current Umbrel operation or start the app first.')
PY
[ "$(docker inspect --format '{{.State.Running}}' altitude-private_db_1)" = true ] || { echo 'The existing database must be running to make a backup.' >&2; exit 1; }
major=$(docker exec altitude-private_db_1 psql -U altitude -d altitude -Atc 'SHOW server_version_num')
case "$major" in ''|*[!0-9]*) echo 'Could not determine the database version.' >&2; exit 1 ;; esac
[ "$((major / 10000))" -eq 17 ] || { echo 'Automatic updates support the existing PostgreSQL 17 database only. A major-version change requires a migration plan.' >&2; exit 1; }

package=$(mktemp -d "$BUNDLE_DIR/.update-package.XXXXXX")
backup=
update_started=0
completed=0
stopped=()
cleanup() {
    result=$?
    trap - EXIT
    if [ "$result" -eq 0 ] && [ "$completed" -ne 1 ]; then result=1; fi
    rm -rf -- "$package"
    if [ "$result" -ne 0 ]; then
        if [ -n "$backup" ] && [ -f "$backup/update-started" ]; then update_started=1; fi
        if [ "$update_started" -eq 0 ] && [ "${#stopped[@]}" -gt 0 ]; then
            docker start "${stopped[@]}" >/dev/null || echo 'Could not resume the previous containers; check Altitude in Umbrel.' >&2
        fi
        if [ -n "$backup" ]; then echo "Update failed. Backup/recovery files: $backup" >&2; fi
        if [ "$update_started" -eq 1 ]; then echo 'Inspect the Umbrel app logs before retrying. No automatic database rollback was attempted.' >&2; fi
    fi
    exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
cp -R "$BUNDLE_DIR/altitude-private/." "$package/"
# Preserve the installed browser port and HTTP/HTTPS cookie policy, not template defaults.
cookie_secure=$(docker inspect --format '{{json .Config.Env}}' altitude-private_api_1 |
    python3 -c 'import json,sys; print(next((item.partition("=")[2] for item in json.load(sys.stdin) if item.startswith("COOKIE_SECURE=")), ""))')
python3 - "$app_data/umbrel-app.yml" "$package/umbrel-app.yml" "$package/docker-compose.yml" "$cookie_secure" <<'PY'
import pathlib, re, sys
old_path, new_path, compose_path = map(pathlib.Path, sys.argv[1:4])
old, new = old_path.read_text(), new_path.read_text()
for text in [old, new]:
    if not re.search(r'^id:\s*[\"\']?altitude-private[\"\']?\s*$', text, re.MULTILINE):
        raise SystemExit('App identity mismatch; refusing to update.')
    if not re.search(r'^\s+dataRoot:\s*[\"\']?data[\"\']?\s*$', text, re.MULTILINE):
        raise SystemExit('Unexpected app storage layout; refusing to update.')
port = re.search(r'^port:\s*([0-9]+)\s*$', old, re.MULTILINE)
if not port:
    raise SystemExit('Cannot determine the installed app port.')
new = re.sub(r'^port:.*$', 'port: ' + port[1], new, flags=re.MULTILINE)
https = re.search(r'^requiresHttps:\s*(true|false)\s*$', old, re.MULTILINE)
new = re.sub(r'^requiresHttps:.*$', 'requiresHttps: ' + (https[1] if https else 'false'), new, flags=re.MULTILINE)
secure = sys.argv[4]
if secure not in ('0', '1'):
    raise SystemExit('Cannot determine the installed cookie policy.')
compose = compose_path.read_text()
compose, count = re.subn(r"^(\s+COOKIE_SECURE:)\s*.*$", lambda m: m[1] + " '" + secure + "'", compose, flags=re.MULTILINE)
if count != 1:
    raise SystemExit('Unexpected API configuration; refusing to update.')
new_path.write_text(new)
compose_path.write_text(compose)
PY
mkdir -p "$registry_dir/backups"
chmod 700 "$registry_dir/backups"
backup=$(mktemp -d "$registry_dir/backups/$(date -u +%Y%m%dT%H%M%SZ).XXXXXX")
# Freeze app writes while keeping PostgreSQL alive for a consistent recovery point.
for container in altitude-private_web_1 altitude-private_api_1; do
    if [ "$(docker inspect --format '{{.State.Running}}' "$container")" = true ]; then
        stopped+=("$container")
        docker stop "$container" >/dev/null
    fi
done
tar --exclude='./data' -czf "$backup/package.tar.gz" -C "$app_data" .
docker exec altitude-private_db_1 pg_dump -U altitude -d altitude --format=custom --no-owner --no-acl > "$backup/database.dump.partial"
[ -s "$backup/database.dump.partial" ] || { echo 'Database backup is empty; aborting update.' >&2; exit 1; }
docker exec -i altitude-private_db_1 pg_restore --list < "$backup/database.dump.partial" > "$backup/database-contents.txt"
mv "$backup/database.dump.partial" "$backup/database.dump"
echo "Database and configuration backed up to: $backup"

# The installer keeps the same app ID, data mount and deterministic database secret.
ALTITUDE_BACKED_UP_UPDATE=1 ALTITUDE_UPDATE_STARTED_FILE="$backup/update-started" ALTITUDE_PACKAGE_DIR="$package" ALTITUDE_REGISTRY_DIR="$registry_dir" "$BUNDLE_DIR/install-native.sh" update
expected_version=$(python3 - "$package/umbrel-app.yml" <<'PY'
import pathlib, re, sys
match = re.search(r'^version:\s*(.+?)\s*$', pathlib.Path(sys.argv[1]).read_text(), re.MULTILINE)
if not match:
    raise SystemExit('Updated package is missing its version.')
print(match[1].strip(chr(34) + chr(39)))
PY
)
# Umbrel lifecycle calls may return before the background operation has settled.
for ((attempt=0; attempt<90; attempt++)); do
    state=$(umbreld client apps.state.query --appId altitude-private)
    status=$(python3 - "$state" <<'PY'
import json, sys
print(json.loads(sys.argv[1]).get('state', 'unknown'))
PY
)
    case "$status" in
        failed|error|broken|not-installed) echo "Umbrel reported update state: $status" >&2; exit 1 ;;
        ready)
            if health=$(docker exec altitude-private_web_1 wget -q -O - http://127.0.0.1:8080/api/health 2>/dev/null); then
                if python3 - "$health" "$app_data/umbrel-app.yml" "$expected_version" <<'PY'
import json, pathlib, re, sys
version = re.search(r'^version:\s*(.+?)\s*$', pathlib.Path(sys.argv[2]).read_text(), re.MULTILINE)
if json.loads(sys.argv[1]).get('status') != 'ok' or not version or version[1].strip(chr(34) + chr(39)) != sys.argv[3]:
    raise SystemExit(1)
PY
                then
                    echo "Altitude updated and healthy. Recovery backup: $backup"
                    completed=1
                    exit 0
                fi
            fi ;;
    esac
    sleep 2
done
echo 'Update did not become ready within three minutes. Inspect Altitude in Umbrel; the backup has been retained.' >&2
exit 1
