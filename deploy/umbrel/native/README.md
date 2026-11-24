# Altitude as a private Umbrel app

This package installs **Altitude with its logo on the Umbrel dashboard**. Umbrel handles app login protection, start/stop/restart, and the persistent app-data directory. Altitude keeps its own account login and workspace setup. Nothing is submitted to the official store or pushed to a public registry, and Umbrel does not need access to your Tangled repository.

Prepared for umbrelOS 2.0.1 on Intel/AMD. The package opens on port **8788** and supports HTTP for private LAN/Tailscale use, as well as HTTPS when available. Your old standalone deployment uses port 8787, so the two are separate installations with separate databases. Existing standalone data is not imported automatically.

## Why there is a local registry

Umbrel's install/update lifecycle pulls every application image. Loading an image archive alone does not satisfy that lifecycle. The installer therefore runs a small registry bound to **127.0.0.1:5099 only**, loads the private images, and pushes them to that registry on the same server. It then pins their digests in the app package. No Docker daemon configuration changes, registry credentials, public repositories, or externally accessible registry ports are needed.

The registry is deployment infrastructure, separate from the Altitude app, with its own restart policy and `registry-data/` directory. Keep it and its files for app updates. The Altitude containers have no Docker socket, privileged mode, host network, or raw host ports. This is a private single-architecture package, not an official-store submission.

## Build on your computer

From the Altitude source checkout, with Docker, Buildx, Docker API 1.48+ and Python 3 available:

```sh
./deploy/umbrel/build-native-bundle.sh .local/umbrel-native
```

The default target is `linux/amd64`, matching this Umbrel. For ARM hardware, set `PLATFORM=linux/arm64`. Images are built locally and exported into the bundle. The dark-background, colourful-logo PNG icon is embedded in the generated manifest, so displaying it does not require a public asset host. Generated images and deployment state are ignored by Git; source packaging files may remain in your private Tangled repository.

## Copy and install

From your computer:

```sh
ssh umbrel@umbrel.local 'mkdir -p ~/altitude-native'
scp -r .local/umbrel-native/. umbrel@umbrel.local:altitude-native/
ssh umbrel@umbrel.local
```

On Umbrel:

```sh
cd ~/altitude-native
sudo ./install-native.sh
```

The installer verifies the architecture and source directory, loads the images, starts the loopback registry, verifies image pulls, and copies **only** the `altitude-private` package into Umbrel's existing official-store source checkout. It installs through `umbreld client apps.install.mutate`. It does not change the official store's Git remote, tracked files, or other apps.

The default source checkout is `/home/umbrel/umbrel/app-stores/getumbrel-umbrel-apps-github-53f74447`. If yours differs, locate it under your Umbrel's `app-stores` directory and run:

```sh
sudo env STORE_PATH=/actual/official/store/checkout ./install-native.sh
```

This is Umbrel's developer sideload method, rather than adding a public community store. A store refresh can discard the source copy; the installed app keeps its separate package/data. Rerun the update installer to stage it again before an update. An install failure can leave a staged package; after inspecting `apps.state` and logs, use the documented update/recovery path rather than deleting app data.

Once Umbrel reports the app ready, refresh its dashboard. Open **Altitude**, sign in to Umbrel if asked, then create your Altitude account and workspace. The launch URL supports HTTP on port 8788. If you choose HTTPS instead, use a certificate trusted by your devices. Web access through the Umbrel dashboard is the default. The `/api/*` routes are whitelisted through Umbrel’s outer login gate so the desktop client can connect. These routes still use Altitude’s account authentication and rate limits; the browser UI remains behind Umbrel login. Enter `http://server.long-shiner.ts.net:8788` in the desktop app. Existing native installations need the updated package applied with `./install-native.sh update` before this works.

## Check installation

On Umbrel:

```sh
sudo umbreld client apps.state.query --appId altitude-private
sudo umbreld client apps.logs.query --appId altitude-private
sudo umbreld client apps.restart.mutate --appId altitude-private
```

Verify the dashboard logo, HTTP launch, account/workspace creation, saved tasks, and persistence after restarting through Umbrel. The package uses `${APP_DATA_DIR}/data/postgres` and declares `storage.dataRoot: data`. A stable database password is derived from Umbrel's app seed; there are no committed credentials. The opt-in same-origin API mode compares the browser Origin with the preserved Host, supporting Umbrel hostnames, LAN IPs and Tailscale IPs without a wildcard CORS policy. Refresh cookies are HttpOnly and SameSite=Strict, with Secure disabled to support this private HTTP deployment. If you later require HTTPS exclusively, enable Secure cookies and `requiresHttps` together.

## Updates and recovery

1. Back up the app database and package before updating. Umbrel can manage app-data backups; also keep a logical PostgreSQL backup for migration recovery.
2. Build a new native bundle locally with a new image tag (the default is a timestamp).
3. Copy its files into the **same** `~/altitude-native` directory without deleting `registry-data/`.
4. Run `sudo ./install-native.sh update`. This pushes the new private images, stages the package and calls Umbrel's update lifecycle. Data is not reset, and the password derivation stays stable.
5. Verify login, saved tasks and restart behavior again.

If a fresh installation failed before Umbrel created its installed manifest, inspect the failed app using the commands above. If there is no app-data directory and only a source package remains, move that one staged package out of the store checkout before retrying `install`. Do not remove an app-data directory or database to clear the guard. For an installed app with an error, retain its data and use `update` after resolving the reported cause.

Keep previous bundles and database backups for rollback. Selecting older images alone may not reverse a database migration. Registry data is not part of Altitude's Umbrel app-data backup; retain the native bundle so it can be rebuilt independently. Removing the native app through Umbrel does not remove this separately managed registry. Stop the registry only when no installs or updates need it.

For a logical database backup on Umbrel:

```sh
mkdir -p ~/altitude-backups
chmod 700 ~/altitude-backups
(umask 077; sudo docker exec altitude-private_db_1 pg_dump -U altitude -d altitude --no-owner --no-acl > ~/altitude-backups/altitude.sql)
```

Do not import a standalone backup into an already initialized database. If migrating from standalone hosting, use an empty target database and a separate, backed-up migration procedure; first-run password and Umbrel lifecycle ownership differ.

## Verification boundary

Local image builds, origin checks, registry push/pull, and container smoke checks can be performed without changing your Umbrel. Final dashboard rendering, Umbrel login and HTTP/HTTPS routing, and the actual `umbreld` install/update lifecycle must be verified on the device. Local Compose checks alone are not proof of a successful native Umbrel installation.

References: [Umbrel packaging](https://github.com/getumbrel/umbrel-apps/blob/master/.agents/skills/umbrel-package-app/SKILL.md), [developer sideload and verification](https://github.com/getumbrel/umbrel-apps/blob/master/.agents/skills/umbrel-test-app/SKILL.md), and [Umbrel's image pull implementation](https://github.com/getumbrel/umbrel/blob/master/packages/umbreld/source/modules/utilities/docker-pull.ts).

## Change the icon on an existing installation

Copy the updated `update-icon.sh` and `altitude-private/umbrel-app.yml` from the bundle into their matching paths under `~/altitude-native` on Umbrel. Then run:

```sh
cd ~/altitude-native
sudo ./update-icon.sh
```

This changes only the installed manifest's icon and restarts Altitude. It preserves the database, credentials, image references, version and other manifest fields. The original manifest is saved as `umbrel-app.yml.before-icon`. Refresh the Umbrel dashboard after the restart. New installations already use this icon.
