#!/usr/bin/env bash
# Extend the offline images with an Umbrel-native package and private registry bootstrap.
set -euo pipefail
DEPLOY_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd -- "$DEPLOY_DIR/../.." && pwd)"
command -v python3 >/dev/null || { echo 'python3 is required to render the manifest.' >&2; exit 1; }
platform=${PLATFORM:-linux/amd64}
tag=${ALTITUDE_IMAGE_TAG:-private-$(date -u +%Y%m%d%H%M%S)}
output=${1:-"$REPO_DIR/.local/umbrel-native-$tag"}
ALTITUDE_IMAGE_TAG="$tag" PLATFORM="$platform" "$DEPLOY_DIR/build-bundle.sh" "$output"
output="$(cd -- "$output" && pwd)"
cp -R "$DEPLOY_DIR/native/altitude-private" "$output/altitude-private"
cp "$DEPLOY_DIR/native/registry-compose.yaml" "$output/registry-compose.yaml"
cp "$DEPLOY_DIR/native/install-native.sh" "$output/install-native.sh"
cp "$DEPLOY_DIR/native/update-native.sh" "$output/update-native.sh"
cp "$DEPLOY_DIR/native/update-icon.sh" "$output/update-icon.sh"
cp "$DEPLOY_DIR/native/README.md" "$output/NATIVE-README.md"
python3 - "$REPO_DIR" "$output" "$tag" <<'PY'
import base64, json, pathlib, re, sys
repo, output = map(pathlib.Path, sys.argv[1:3])
tag = sys.argv[3]
manifest = output / 'altitude-private/umbrel-app.yml'
version = json.loads((repo / 'frontend/package.json').read_text())['version']
text = re.sub(r'^version:.*$', 'version: ' + version + '-' + tag, manifest.read_text(), flags=re.MULTILINE)
icon = base64.b64encode((repo / 'frontend/public/icons/options/dark-colour.png').read_bytes()).decode()
manifest.write_text(text + '\nicon: "data:image/png;base64,' + icon + '"\n')
compose = output / 'altitude-private/docker-compose.yml'
compose.write_text(compose.read_text().replace(':bundle', ':' + tag))
PY
docker pull --platform "$platform" registry:2.8.3
docker image save --platform "$platform" registry:2.8.3 | gzip > "$output/registry-image.tar.gz"
echo "Native private package ready: $output"
echo 'Follow NATIVE-README.md; the separate standalone instructions are optional.'
