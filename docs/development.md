# Altitude development guide

## Start locally with Docker

Install Docker with Compose. From the repository root, run:

```sh
docker compose up --build
```

Open [the web app](http://localhost:5173) and create a local account. The [API health endpoint](http://127.0.0.1:8080/api/health) should return `{"status":"ok"}`.

Frontend changes reload through Vite. After changing Go source or database migrations, rebuild the API with `docker compose up -d --build api`. The API applies migrations at startup. Use `docker compose down` to stop the stack and keep its database volume. The bundled database credentials are for local development.

## Run the web app and API without Docker

Install Go 1.25 or later, PostgreSQL 17, and Node.js 22.12 or later. Create a local PostgreSQL database and a role that can run migrations in that database. In one terminal:

```sh
cd backend
export DATABASE_URL='postgres://altitude:password@127.0.0.1:5432/altitude?sslmode=disable'
export COOKIE_SECURE=0
go run ./cmd/api
```

Replace the example connection string with your local database credentials. The Go process reads exported environment variables. Keep secure cookies enabled for hosted HTTPS deployments.

In another terminal:

```sh
cd frontend
npm ci
npm run dev
```

Vite serves the app on port 5173 and forwards `/api` to `http://127.0.0.1:8080`. To use another API address, set `API_PROXY_TARGET` when starting Vite. Set `HTTP_ADDR` on the Go process to change its listener.

## Run the desktop or Android app

**Desktop.** Install stable Rust and the Tauri system dependencies for your platform. The [Linux CI workflow](../.github/workflows/linux.yml) lists the packages used on Ubuntu. Start the API, then run:

```sh
cd frontend
npm ci
npm run tauri dev
```

On first launch, enter `http://127.0.0.1:8080` for the local API, or enter the URL of your hosted Altitude instance. Tauri starts Vite or reuses the Vite server from the same checkout. If the Docker web service is already using port 5173, stop that service with `docker compose stop web` while keeping the Docker API and database running. Use `npm run tauri build` from `frontend/` to build a desktop bundle.

**Android.** Install JDK 17, Android SDK 35 with platform tools, and Node.js 22.12 or later. With a USB-debugging-enabled device connected, run this from the repository root:

```sh
./app-android/run-android
```

The app uses the server address saved on the device. For a local API on a physical device, run `adb reverse tcp:8080 tcp:8080` and enter `http://127.0.0.1:8080` in Altitude. The standard Android emulator can reach the host API at `http://10.0.2.2:8080`. See the [Android guide](../app-android/README.md) for wireless debugging, APK builds, and optional Firebase push configuration.

## Find your way around

| Path | What lives there |
| --- | --- |
| [`frontend/src/`](../frontend/src/) | Shared React and TypeScript interface for web and desktop |
| [`frontend/src-tauri/`](../frontend/src-tauri/) | Tauri desktop shell, native API transport, tray, and packaging |
| [`app-android/`](../app-android/) | Native Kotlin and Jetpack Compose client |
| [`backend/cmd/api/`](../backend/cmd/api/) | Go API startup and scheduled jobs |
| [`backend/internal/api/`](../backend/internal/api/) | API handlers and integration tests |
| [`backend/db/migrations/`](../backend/db/migrations/) | PostgreSQL schema migrations |
| [`deploy/umbrel/`](../deploy/umbrel/) | Private deployment and native Umbrel packaging |

## Verify changes

Run the backend suite from the repository root with Go and Docker installed:

```sh
./backend/tests/run.sh
```

This starts a separate test database, runs the Go suite with the race detector and `go vet`, and removes the test stack afterward. It uses ports 15432 for PostgreSQL and 18080 for the API by default. Override them with `API_TEST_DB_PORT` and `API_TEST_PORT` if needed.

For a quick Go check, run `go test ./...` from `backend/`. Database integration tests require `TEST_DATABASE_URL`. Point it at a test database where the test role can create and drop schemas.

| Area | Check |
| --- | --- |
| Web and shared UI | From `frontend/`, run `npm run build`. |
| Desktop shell | From `frontend/src-tauri/`, run `cargo check --locked`. |
| Desktop dev server and sessions | From the root, run `node --test frontend/scripts/test-dev-tauri.mjs frontend/scripts/test-server-connection.mjs`. |
| Android | From `app-android/`, run `./gradlew :app:assembleDebug`. |
| Native Umbrel updater | From the root, run `python3 -m unittest discover -s deploy/umbrel/native/tests`. |

## Release and deployment

Use the root `./version-bump` script with `patch`, `minor`, or `major` to update the version across the web, desktop, Android, and Umbrel manifests. Review and commit the changes before tagging a release. See the [desktop release workflow](../.github/workflows/desktop-release.yml) and [Android build workflow](../.github/workflows/android.yml) for CI packaging.

For a hosted instance, follow the [private Docker deployment guide](../deploy/umbrel/README.md) or the [native Umbrel guide](../deploy/umbrel/native/README.md). The Go API deletes tasks that have been Done for more than 24 hours at midnight Europe/Oslo by default. Set `TASK_CLEANUP_TIMEZONE` in the API environment to use a different IANA time zone. Completed parents with unfinished or recent subtasks are kept. Existing completed tasks get a 24-hour grace period when the completion-time migration runs. The API must be running at midnight for that day's cleanup.
