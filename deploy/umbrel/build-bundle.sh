#!/usr/bin/env bash
# Build privately and export a complete, architecture-specific offline deployment.
set -euo pipefail
DEPLOY_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd -- "$DEPLOY_DIR/../.." && pwd)"
platform=${PLATFORM:-linux/amd64}
case "$platform" in linux/amd64|linux/arm64) ;; *) echo 'PLATFORM must be linux/amd64 or linux/arm64.' >&2; exit 1 ;; esac
stamp=$(date -u +%Y%m%d%H%M%S)
tag=${ALTITUDE_IMAGE_TAG:-private-$stamp}
case "$tag" in ''|*[!a-zA-Z0-9_.-]*) echo 'Invalid ALTITUDE_IMAGE_TAG.' >&2; exit 1 ;; esac
output=${1:-"$REPO_DIR/.local/umbrel-$tag"}
# Resolve relative output before invoking Docker from other locations.
mkdir -p -- "$(dirname -- "$output")"
output="$(cd -- "$(dirname -- "$output")" && pwd)/$(basename -- "$output")"
if [ -e "$output" ]; then echo "Output already exists: $output" >&2; exit 1; fi
for tool in docker gzip; do command -v "$tool" >/dev/null || { echo "Missing tool: $tool" >&2; exit 1; }; done

docker buildx build --platform "$platform" --load \
    --tag "altitude-api:$tag" "$REPO_DIR/backend"
docker buildx build --platform "$platform" --load \
    --build-context "deployment=$DEPLOY_DIR" \
    --file "$DEPLOY_DIR/Dockerfile.web" \
    --tag "altitude-web:$tag" "$REPO_DIR/frontend"
docker pull --platform "$platform" postgres:17-alpine

mkdir -- "$output"
for file in compose.yaml configure.sh backup.sh README.md; do cp "$DEPLOY_DIR/$file" "$output/$file"; done
printf '%s\n' "$tag" > "$output/IMAGE_TAG"
printf '%s\n' "$platform" > "$output/PLATFORM"
# Requires Docker API 1.48+; export only the target's architecture.
docker image save --platform "$platform" "altitude-api:$tag" "altitude-web:$tag" postgres:17-alpine \
    | gzip > "$output/images.tar.gz"
echo "Private bundle ready: $output"
echo "Target: $platform. Nothing was pushed to a registry."
