# Altitude for Android

A standalone native Android client built with Kotlin and Jetpack Compose. It connects directly to the Go backend. Task descriptions embed the same Markdown editor as the web app in a local Android WebView. The rest of the app uses native Compose screens.

## Run

From this `app-android` directory, connect your USB-debugging-enabled phone and run:

```sh
./run-android
```

This builds, installs, and opens Altitude on the connected phone for development against a hosted server. It requires JDK 17 and Android SDK 35 with platform tools. The command locates ADB on your PATH or in your Android SDK. It targets the USB phone even when an emulator is running. For a phone paired through Wireless debugging, use `./run-android --wifi ADB_SERIAL`. The command exits after launching the app.

To mirror and control the same phone after launch, install `scrcpy` and add `--mirror`. The command runs until the mirror closes.

```sh
./run-android --mirror
./run-android --wifi ADB_SERIAL --mirror
```

The app uses the server saved on the device. On first launch, enter your hosted Altitude URL, or prefill it at build time:

```sh
ALTITUDE_API_URL=https://tasks.example.com/api ./run-android
```

Open this `android` directory in Android Studio. Use JDK 17, install Android SDK 35, sync Gradle, and run `app` on an emulator or device (Android 8.0/API 26 or later).

### Manual builds and local backend testing

Android builds require Node.js 22.12 or newer and npm to bundle the shared Markdown editor. Gradle installs the frontend dependencies when they are missing. The packaged editor runs offline on the device.

From this directory:

```sh
./gradlew :app:assembleDebug
```

The APK is generated at `app/build/outputs/apk/debug/app-debug.apk`.

To test against a local backend, start it from the repository root with `docker compose up --build`. Debug builds default to `http://10.0.2.2:8080/api` for Android emulators. For a physical device connected by USB, forward port 8080 and override the API URL:

```sh
adb reverse tcp:8080 tcp:8080
./gradlew :app:assembleDebug -PALTITUDE_API_URL=http://127.0.0.1:8080/api
```

For a hosted server:

```sh
./gradlew :app:assembleRelease -PALTITUDE_API_URL=https://tasks.example.com/api
```

On first launch, enter the Server URL and tap Connect. The app checks the API and saves the address on this device. Change it from sign-in or Settings; connecting clears the previous session. HTTP is supported for private LAN and Tailscale servers, including release builds. Use HTTPS for public servers. The build-time URL supplies the initial field value.

Release builds require your own signing configuration before distribution. Do not commit signing keys or `local.properties`.

## Alpha APK for device testing

Run with JDK 17 and the Android SDK configured:

```sh
./build-alpha
```

Install `app/build/outputs/apk/alpha/app-alpha.apk` on your phone. This is a signed, non-debuggable build based on the release configuration. It appears as **Altitude Alpha** and installs alongside Altitude with its own local settings. It uses the same backend and can change real server data.

The script creates a dedicated alpha signing key and password in `.local/alpha-signing/` on first use. These files are ignored by Git. Back up this directory privately and keep using the same key to install alpha updates without uninstalling. This key is separate from the eventual production signing key.

Choose your server on first launch; no USB forwarding or computer connection is needed when the phone can reach that server. For a Tailscale address, connect Tailscale on the phone.

For later alpha versions, increase the version code:

```sh
./build-alpha -PALTITUDE_VERSION_NAME=0.1.1 -PALTITUDE_VERSION_CODE=2
```

## Included

- Sign in, account registration, and password reset by email code against the existing API.
- Desktop-inspired white surfaces, gray navigation drawer, compact task rows, and list color accents.
- Workspace selection and creation, list selection and creation, with favorites grouped in the drawer.
- Workspace owners can invite existing accounts by email and resend pending or inactive invitations. Open the workspace switcher for the **Workspace invitations** inbox and **Share workspace**. Accepted workspaces are marked with a people icon.
- The in-app bell shows unread workspace invitations and task completions. Selecting a notification marks it as read and removes it from the inbox. Pending invitations open the **Workspace invitations** screen.
- Task search and status filtering within the selected list, with tasks displayed together in list order.
- Full-screen task creation and editing: title, description, list, status, priority, and due date; unsaved-change confirmation and date validation.
- Complete and reopen tasks, refresh data, and sign out.
- In-memory access tokens and automatic refresh on expired access tokens. Refresh cookies are encrypted with Android Keystore and excluded from backups, allowing sessions to resume after process termination. Sign-out and server changes clear the saved session. Expired or revoked sessions require signing in again.
- Loading and API error feedback. Failed saves keep the editor open.

This is an initial native client, not full web feature parity. List customization, deletion, board views, ordering, offline support, and persistent sign-in are not implemented. Task descriptions are edited as raw text; existing rich text/Markdown from other clients is not rendered. Changes reload from the server after saving; there is no background synchronization.

## Android push notifications

The in-app inbox works with any Altitude server that supports notifications. For Android system notifications, register the package name of the build you install (`eu.rafms.altitude` or `eu.rafms.altitude.alpha`) in a Firebase project with Cloud Messaging enabled. From that Android app’s Firebase configuration, supply these Gradle properties:

| Gradle property | Firebase configuration field |
| --- | --- |
| `ALTITUDE_FCM_APP_ID` | `client_info.mobilesdk_app_id` |
| `ALTITUDE_FCM_SENDER_ID` | `project_info.project_number` |
| `ALTITUDE_FCM_API_KEY` | `api_key.current_key` |
| `ALTITUDE_FCM_PROJECT_ID` | `project_info.project_id` |

Pass the properties with `-P` or set them in your user Gradle properties. On the API server, set `FCM_CREDENTIALS_FILE` to a readable service account JSON file for that project with permission to send FCM messages. For a container deployment, mount the file read-only and set the environment variable to its path inside the container. Keep the service account file on the server.

After upgrading the backend and installing the configured Android build on a device with Google Play services, sign in and allow notifications. The system alert shows the event type. Opening it uses the signed-in account to mark the inbox item as read and opens pending invitations.
