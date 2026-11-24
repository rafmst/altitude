#!/usr/bin/env bash
# Run ON UMBREL with sudo. No public registry or Git host is used.
set -euo pipefail
BUNDLE_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$BUNDLE_DIR"
if [ "$(id -u)" -ne 0 ]; then echo 'Run this script on Umbrel with sudo.' >&2; exit 1; fi
for tool in docker umbreld gzip python3; do command -v "$tool" >/dev/null || { echo "Missing tool: $tool" >&2; exit 1; }; done
mode=${1:-install}
case "$mode" in install|update) ;; *) echo 'Usage: sudo ./install-native.sh [install|update]' >&2; exit 1 ;; esac
if [ "$mode" = update ] && [ "${ALTITUDE_BACKED_UP_UPDATE:-0}" != 1 ]; then
    exec "$BUNDLE_DIR/update-native.sh"
fi
package_dir=${ALTITUDE_PACKAGE_DIR:-$BUNDLE_DIR/altitude-private}
registry_dir=${ALTITUDE_REGISTRY_DIR:-$BUNDLE_DIR}

store_path=${STORE_PATH:-/home/umbrel/umbrel/app-stores/getumbrel-umbrel-apps-github-53f74447}
if [ ! -d "$store_path/.git" ]; then
    echo 'Official Umbrel app-store checkout not found. Set STORE_PATH to its actual path.' >&2
    exit 1
fi
platform=$(cat PLATFORM)
case "$platform/$(uname -m)" in linux/amd64/x86_64|linux/arm64/aarch64|linux/arm64/arm64) ;; *) echo 'Bundle architecture does not match this server.' >&2; exit 1 ;; esac
# The fresh-install path must not overwrite a prior package or an existing installation.
app_data="$(dirname -- "$(dirname -- "$store_path")")/app-data/altitude-private"
if [ "$mode" = install ] && { [ -e "$store_path/altitude-private" ] || [ -e "$app_data" ]; }; then
    echo 'Altitude package/data already exists. Use update after backing up, or inspect the existing installation.' >&2
    exit 1
fi
if [ "$mode" = update ] && [ ! -f "$app_data/umbrel-app.yml" ]; then
    echo 'No installed altitude-private app found at the expected app-data path.' >&2
    exit 1
fi
# Default to a different app port than the old standalone deployment (8787).
# Check the proposed port before installing. During update Umbrel already owns it.
app_port=$(python3 - "$package_dir/umbrel-app.yml" <<'PYPORT'
import pathlib, re, sys
match = re.search(r'^port: ([0-9]+)$', pathlib.Path(sys.argv[1]).read_text(), re.MULTILINE)
if not match or not 1024 <= int(match[1]) <= 65535 or 40000 <= int(match[1]) <= 49999:
    raise SystemExit('Manifest must declare a valid, non-reserved app port.')
print(match[1])
PYPORT
)
if [ "$mode" = install ] && command -v ss >/dev/null && [ -n "$(ss -H -ltn "sport = :$app_port")" ]; then
    echo "Port $app_port is in use. Choose a free port in altitude-private/umbrel-app.yml first." >&2
    exit 1
fi

gzip -dc images.tar.gz | docker image load
gzip -dc registry-image.tar.gz | docker image load
docker compose --project-directory "$registry_dir" -f "$BUNDLE_DIR/registry-compose.yaml" up -d
python3 - <<'PY'
import time, urllib.request
for attempt in range(60):
    try:
        with urllib.request.urlopen('http://127.0.0.1:5099/v2/', timeout=2) as response:
            if response.status == 200:
                break
    except OSError:
        time.sleep(1)
else:
    raise SystemExit('Private registry did not become ready on loopback port 5099.')
PY
tag=$(cat IMAGE_TAG)
for pair in altitude-api:altitude-api altitude-web:altitude-web postgres:altitude-postgres; do
    source_name=${pair%%:*}
    target_name=${pair#*:}
    source_tag=$tag
    if [ "$source_name" = postgres ]; then source_tag=17-alpine; fi
    target="localhost:5099/$target_name:$tag"
    docker image tag "$source_name:$source_tag" "$target"
    docker image push "$target"
done

# Capture immutable registry digests only after all private pushes have succeeded.
staging=$(mktemp -d "$store_path/.altitude-package.XXXXXX")
trap 'rm -rf -- "$staging"' EXIT
cp -R "$package_dir/." "$staging/"
find "$staging" -name .gitkeep -delete
python3 - "$staging/docker-compose.yml" "$tag" <<'PY'
import pathlib, re, subprocess, sys
path = pathlib.Path(sys.argv[1])
text = path.read_text()
for name in ['altitude-api', 'altitude-web', 'altitude-postgres']:
    ref = 'localhost:5099/' + name + ':' + sys.argv[2]
    # Prove that the Umbrel daemon can pull this private reference itself.
    subprocess.run(['docker', 'pull', ref], check=True)
    digest_refs = subprocess.check_output(['docker', 'image', 'inspect', ref, '--format', '{{range .RepoDigests}}{{println .}}{{end}}'], text=True).splitlines()
    digest = next((value.split('@',1)[1] for value in digest_refs if value.startswith('localhost:5099/' + name + '@')), None)
    if not digest or not re.fullmatch(r'sha256:[0-9a-f]{64}', digest):
        raise SystemExit('Missing registry digest for ' + name)
    text = text.replace(ref, ref + '@' + digest)
path.write_text(text)
PY
# Only package files are copied; never touch app-data or unrelated store entries.
mkdir -p "$store_path/altitude-private"
cp -R "$staging/." "$store_path/altitude-private/"
chown -R 1000:1000 "$store_path/altitude-private"
umbreld client appStore.registry.query >/dev/null
if [ "$mode" = update ]; then
    if [ -n "${ALTITUDE_UPDATE_STARTED_FILE:-}" ]; then : > "$ALTITUDE_UPDATE_STARTED_FILE"; fi
    umbreld client apps.update.mutate --appId altitude-private
else
    umbreld client apps.install.mutate --appId altitude-private
fi
umbreld client apps.state.query --appId altitude-private
echo 'Package submitted to Umbrel. Check its dashboard for Altitude and wait for it to be ready.'
echo 'Keep this bundle directory and its loopback registry running for future app updates.'
