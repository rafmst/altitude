#!/usr/bin/env sh
# Generate deployment-only configuration without changing an existing installation.
set -eu
cd "$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
if [ -e .env ]; then
    echo '.env already exists; edit it deliberately rather than rotating database credentials.' >&2
    exit 1
fi
origin=${1:-http://umbrel.local:8787}
bind_ip=${2:-127.0.0.1}
port=${3:-8787}
case "$origin" in
    http://*|https://*) ;;
    *) echo 'Supply an http:// or https:// origin, without a path.' >&2; exit 1 ;;
esac
# Values are written to Compose dotenv syntax: reject shell/dotenv metacharacters.
case "$origin" in
    *[!a-zA-Z0-9.:/-]*|*/|*://*/*/*) echo 'Use one plain origin without a trailing slash or path.' >&2; exit 1 ;;
esac
host=${origin#*://}
case "$host" in ''|*/*) echo 'The origin must contain a hostname and no path.' >&2; exit 1 ;; esac
case "$bind_ip" in ''|*[!0-9.]* ) echo 'BIND_IP must be an IPv4 address.' >&2; exit 1 ;; esac
case "$port" in ''|*[!0-9]* ) echo 'Port must be a number.' >&2; exit 1 ;; esac
if [ "$port" -lt 1024 ] || [ "$port" -gt 65535 ]; then echo 'Use a port between 1024 and 65535.' >&2; exit 1; fi
command -v openssl >/dev/null || { echo 'openssl is required to generate the database password.' >&2; exit 1; }
umask 077
password=$(openssl rand -hex 32)
secure=0
case "$origin" in https://*) secure=1 ;; esac
# noclobber prevents two configure processes from replacing each other's secrets.
(set -C; cat > .env <<CONFIG
DB_PASSWORD=$password
ALLOWED_ORIGINS=$origin
COOKIE_SECURE=$secure
BIND_IP=$bind_ip
HTTP_PORT=$port
ALTITUDE_IMAGE_TAG=$(cat IMAGE_TAG 2>/dev/null || printf private)
CONFIG
)
echo "Configured Altitude at $origin (bind $bind_ip:$port)."
echo 'Keep .env private and retain it across updates.'
