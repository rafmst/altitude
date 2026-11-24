"""Exercise update safety with disposable files and mocked server tools; never use SSH/Docker."""
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import tarfile
import tempfile
import unittest

REPO = Path(__file__).resolve().parents[4]
UPDATER = REPO / "deploy/umbrel/native/update-native.sh"
MOCK = r'''#!/usr/bin/env python3
import json, os, pathlib, shutil, sys
name = pathlib.Path(sys.argv[0]).name
args = sys.argv[1:]
path = pathlib.Path(os.environ['TEST_STATE'])
s = json.loads(path.read_text())
s['calls'].append([name] + args)
def save(): path.write_text(json.dumps(s))
if name == 'id': print('0')
elif name == 'flock':
    save()
    sys.exit(1 if s.get('failure') == 'lock' else 0)
elif name == 'ssh':
    save()
    sys.exit(1 if s.get('failure') == 'ssh' else 0)
elif name == 'scp':
    source = pathlib.Path(args[-2].rstrip('/.'))
    assert (source/'update-native.sh').is_file()
    assert (source/'install-native.sh').is_file()
    assert (source/'images.tar.gz').is_file()
    save()
    sys.exit(1 if s.get('failure') == 'transfer' else 0)
elif name == 'umbreld':
    status = 'broken' if s.get('updated') and s.get('failure') == 'health' else 'ready'
    print(json.dumps({'state': status}))
elif name == 'docker':
    if args[0] == 'inspect':
        if args[2] == '{{.State.Running}}': print(str(s['containers'][args[-1]]).lower())
        else: print(json.dumps(['COOKIE_SECURE=0']))
    elif args[0] == 'stop': s['containers'][args[-1]] = False
    elif args[0] == 'start':
        for container in args[1:]: s['containers'][container] = True
    elif 'psql' in args: print(s.get('major', 170012))
    elif 'pg_dump' in args:
        if s.get('failure') == 'backup':
            save(); sys.exit(1)
        if s.get('failure') != 'empty-backup': sys.stdout.buffer.write(b'PGDMP-disposable-test')
    elif 'pg_restore' in args:
        assert sys.stdin.buffer.read().startswith(b'PGDMP')
        print('verified archive contents')
    elif 'wget' in args: print(json.dumps({'status':'ok'}))
    else: raise AssertionError(args)
elif name == 'install-native.sh':
    s['registry_dir'] = os.environ['ALTITUDE_REGISTRY_DIR']
    if s.get('failure') == 'preparation':
        save(); sys.exit(1)
    pathlib.Path(os.environ['ALTITUDE_UPDATE_STARTED_FILE']).touch()
    if s.get('failure') == 'migration':
        save(); sys.exit(1)
    package = pathlib.Path(os.environ['ALTITUDE_PACKAGE_DIR'])
    s['staged_compose'] = (package/'docker-compose.yml').read_text()
    shutil.copyfile(package/'umbrel-app.yml', pathlib.Path(os.environ['TEST_APP_DATA'])/'umbrel-app.yml')
    s['updated'] = True
    for container in s['containers']: s['containers'][container] = True
else: raise AssertionError(name)
save()
'''


class UpdateSafety(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="altitude-update-test-")
        self.root = Path(self.temp.name)
        self.bundle = self.root / "release"
        self.bundle.mkdir()
        self.registry = self.root / "stable-registry"
        self.registry.mkdir()
        self.app_data = self.root / "umbrel/app-data/altitude-private"
        self.app_data.mkdir(parents=True)
        self.store = self.root / "umbrel/app-stores/official"
        self.store.mkdir(parents=True)
        original = "id: altitude-private\nstorage:\n  dataRoot: data\nversion: old\nport: 8999\nrequiresHttps: false\n"
        (self.app_data / "umbrel-app.yml").write_text(original)
        (self.app_data / ".env").write_text("DB_PASSWORD=disposable-test-only\n")
        (self.app_data / "data/postgres").mkdir(parents=True)
        self.sentinel = self.app_data / "data/postgres/preserve-me"
        self.sentinel.write_text("existing user data")
        package = self.bundle / "altitude-private"
        package.mkdir()
        (package / "umbrel-app.yml").write_text(original.replace("version: old", "version: new").replace("8999", "8788").replace("requiresHttps: false", "requiresHttps: true"))
        (package / "docker-compose.yml").write_text("services:\n  api:\n    environment:\n      COOKIE_SECURE: '1'\n")
        self.mock_dir = self.root / "bin"
        self.mock_dir.mkdir()
        for name in ["id", "flock", "docker", "umbreld", "ssh", "scp"]:
            file = self.mock_dir / name
            file.write_text(MOCK)
            file.chmod(0o755)
        installer = self.bundle / "install-native.sh"
        installer.write_text(MOCK)
        installer.chmod(0o755)
        shutil.copy2(UPDATER, self.bundle / "update-native.sh")
        self.state_file = self.root / "state.json"
        self.state_file.write_text(json.dumps({"calls": [], "containers": {"altitude-private_web_1": True, "altitude-private_api_1": True, "altitude-private_db_1": True}}))
        self.env = {**os.environ, "PATH": str(self.mock_dir) + ":" + os.environ["PATH"], "TEST_STATE": str(self.state_file), "TEST_APP_DATA": str(self.app_data), "ALTITUDE_REGISTRY_DIR": str(self.registry), "STORE_PATH": str(self.store)}

    def tearDown(self):
        self.temp.cleanup()

    def state(self):
        return json.loads(self.state_file.read_text())

    def configure(self, **kwargs):
        state = self.state()
        state.update(kwargs)
        self.state_file.write_text(json.dumps(state))

    def run_update(self):
        return subprocess.run([str(self.bundle / "update-native.sh")], env=self.env, capture_output=True, text=True, timeout=20)

    def backups(self):
        folder = self.registry / "backups"
        return list(folder.iterdir()) if folder.exists() else []

    def test_success_preserves_data_settings_and_validated_backup(self):
        result = self.run_update()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Altitude updated and healthy", result.stdout)
        self.assertEqual(self.sentinel.read_text(), "existing user data")
        manifest = (self.app_data / "umbrel-app.yml").read_text()
        self.assertIn("version: new", manifest)
        self.assertIn("port: 8999", manifest)
        self.assertIn("requiresHttps: false", manifest)
        state = self.state()
        self.assertIn("COOKIE_SECURE: '0'", state["staged_compose"])
        self.assertEqual(state["registry_dir"], str(self.registry))
        backup, = self.backups()
        self.assertTrue((backup / "database.dump").read_bytes().startswith(b"PGDMP"))
        self.assertEqual(stat.S_IMODE(backup.stat().st_mode), 0o700)
        self.assertEqual(stat.S_IMODE((backup / "database.dump").stat().st_mode), 0o600)
        with tarfile.open(backup / "package.tar.gz") as archive:
            names = archive.getnames()
            self.assertIn("./.env", names)
            self.assertFalse(any(name.startswith("./data") for name in names))
        self.assertFalse(list(self.bundle.glob(".update-package.*")))
        calls = state["calls"]
        dump = next(i for i, call in enumerate(calls) if "pg_dump" in call)
        verify = next(i for i, call in enumerate(calls) if "pg_restore" in call)
        install = next(i for i, call in enumerate(calls) if call[0] == "install-native.sh")
        self.assertLess(dump, verify)
        self.assertLess(verify, install)

    def test_failed_or_empty_backup_resumes_old_app_without_updating(self):
        for failure in ["backup", "empty-backup"]:
            with self.subTest(failure=failure):
                self.configure(failure=failure)
                result = self.run_update()
                self.assertNotEqual(result.returncode, 0)
                self.assertNotIn("install-native.sh", [call[0] for call in self.state()["calls"]])
                self.assertTrue(all(self.state()["containers"].values()))
                self.assertIn("version: old", (self.app_data / "umbrel-app.yml").read_text())
                self.assertEqual(self.sentinel.read_text(), "existing user data")

    def test_image_preparation_failure_resumes_previous_containers(self):
        self.configure(failure="preparation")
        result = self.run_update()
        self.assertNotEqual(result.returncode, 0)
        self.assertTrue(all(self.state()["containers"].values()))
        self.assertTrue((self.backups()[0] / "database.dump").is_file())
        self.assertNotIn("No automatic database rollback", result.stderr)

    def test_failure_after_migration_invocation_keeps_backup_without_rollback(self):
        self.configure(failure="migration")
        result = self.run_update()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("No automatic database rollback", result.stderr)
        self.assertTrue((self.backups()[0] / "database.dump").is_file())
        self.assertFalse(any(call[:2] == ["docker", "start"] for call in self.state()["calls"]))
        self.assertEqual(self.sentinel.read_text(), "existing user data")

    def test_overlapping_update_and_database_major_change_are_rejected(self):
        for settings in [{"failure": "lock"}, {"failure": "", "major": 180001}]:
            with self.subTest(settings=settings):
                self.configure(**settings)
                self.assertNotEqual(self.run_update().returncode, 0)
                self.assertFalse(any(call[:2] == ["docker", "stop"] for call in self.state()["calls"]))
                self.assertFalse(self.backups())

    def test_unhealthy_result_is_not_reported_as_success(self):
        self.configure(failure="health")
        result = self.run_update()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("update state: broken", result.stderr)
        self.assertTrue((self.backups()[0] / "database.dump").is_file())

    def test_identity_mismatch_never_stops_or_updates_the_app(self):
        manifest = self.bundle / "altitude-private/umbrel-app.yml"
        manifest.write_text(manifest.read_text().replace("id: altitude-private", "id: another-app"))
        result = self.run_update()
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse(any(call[:2] == ["docker", "stop"] for call in self.state()["calls"]))

    def test_local_command_uploads_isolated_release_and_uses_server_target(self):
        for name in ["images.tar.gz", "registry-image.tar.gz", "IMAGE_TAG", "PLATFORM", "registry-compose.yaml"]:
            (self.bundle / name).write_text("disposable test fixture")
        env = {**self.env, "UMBREL_SSH_TARGET": "umbrel@server.long-shiner.ts.net"}
        result = subprocess.run([str(REPO / "umbrel-update"), "--bundle", str(self.bundle)], env=env, capture_output=True, text=True, timeout=20)
        self.assertEqual(result.returncode, 0, result.stderr)
        calls = self.state()["calls"]
        transfer, = [call for call in calls if call[0] == "scp"]
        self.assertIn("umbrel@server.long-shiner.ts.net:altitude-native/releases/update-", transfer[-1])
        update, = [call for call in calls if call[0] == "ssh" and "sudo env" in call[-1]]
        self.assertEqual(update[1:3], ["-t", "umbrel@server.long-shiner.ts.net"])
        self.assertIn("ALTITUDE_REGISTRY_DIR", update[-1])
        self.assertNotIn("--delete", " ".join(transfer))

    def test_ssh_failure_does_not_upload_or_apply_an_update(self):
        self.configure(failure="ssh")
        result = subprocess.run([str(REPO / "umbrel-update"), "--bundle", str(self.bundle)], env=self.env, capture_output=True, text=True, timeout=20)
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse(any(call[0] == "scp" for call in self.state()["calls"]))


if __name__ == "__main__":
    unittest.main(verbosity=2)
