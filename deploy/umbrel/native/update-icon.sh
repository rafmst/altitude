#!/usr/bin/env bash
# Update only an installed app's icon; leave its database, secrets and images alone.
set -euo pipefail
BUNDLE_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
if [ "$(id -u)" -ne 0 ]; then echo 'Run on Umbrel with sudo.' >&2; exit 1; fi
command -v umbreld >/dev/null || { echo 'umbreld is required.' >&2; exit 1; }
python3 - "$BUNDLE_DIR/altitude-private/umbrel-app.yml" "${UMBREL_ROOT:-/home/umbrel/umbrel}/app-data/altitude-private/umbrel-app.yml" <<'PY'
import base64, os, pathlib, re, shutil, stat, sys, tempfile
source, target = map(pathlib.Path, sys.argv[1:])
if not target.is_file():
    raise SystemExit('Installed Altitude manifest not found; install the native package first.')
match = re.search(r'^icon: "(data:image/png;base64,[A-Za-z0-9+/=]+)"$', source.read_text(), re.MULTILINE)
if not match or not base64.b64decode(match[1].split(',', 1)[1], validate=True).startswith(b'\x89PNG\r\n\x1a\n'):
    raise SystemExit('The bundle does not contain a valid PNG icon.')
original = target.read_text()
line = 'icon: "' + match[1] + '"'
updated = re.sub(r'^icon:.*$', line, original, flags=re.MULTILINE) if re.search(r'^icon:', original, re.MULTILINE) else original.rstrip() + '\n' + line + '\n'
if updated != original:
    backup = target.with_name(target.name + '.before-icon')
    if not backup.exists():
        shutil.copy2(target, backup)
    info = target.stat()
    fd, name = tempfile.mkstemp(prefix='.altitude-icon-', dir=target.parent)
    try:
        with os.fdopen(fd, 'w') as stream:
            stream.write(updated)
        os.chmod(name, stat.S_IMODE(info.st_mode))
        os.chown(name, info.st_uid, info.st_gid)
        os.replace(name, target)
    finally:
        if os.path.exists(name):
            os.unlink(name)
print('Updated the installed icon; all other manifest fields were preserved.')
PY
umbreld client apps.restart.mutate --appId altitude-private
echo 'Refresh the Umbrel dashboard to see the dark-background colourful icon.'
