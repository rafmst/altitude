#[cfg(desktop)]
mod app_icon;
use serde::Serialize;
use tauri::{Manager, State};
mod server;
#[cfg(desktop)]
mod session;
use std::sync::Mutex;

struct Connection {
    client: reqwest::Client,
    base: Option<String>,
    #[cfg(desktop)]
    jar: std::sync::Arc<reqwest::cookie::Jar>,
}
struct ApiClient(Mutex<Connection>);
#[derive(Serialize)]
struct ApiResponse {
    status: u16,
    body: String,
}

// Refresh credentials stay in native storage and never cross into JavaScript.
#[tauri::command]
async fn api_request(
    state: State<'_, ApiClient>,
    path: String,
    method: String,
    body: Option<serde_json::Value>,
    access: Option<String>,
) -> Result<ApiResponse, String> {
    let (route, query) = match path.split_once('?') {
        Some((route, query)) => (route, Some(query)),
        None => (path.as_str(), None),
    };
    if let Some(query) = query {
        let value = query
            .strip_prefix("workspace_id=")
            .ok_or("Invalid API query")?;
        if value.is_empty() || !value.bytes().all(|c| c.is_ascii_digit()) {
            return Err("Invalid workspace ID".into());
        }
    }
    if !route.starts_with('/')
        || path.contains("..")
        || path.contains('#')
        || path.contains('\\')
        || !route
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '/' || c == '-')
    {
        return Err("Invalid API path".into());
    }
    let verb = match method.as_str() {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        "PATCH" => reqwest::Method::PATCH,
        "DELETE" => reqwest::Method::DELETE,
        _ => return Err("Invalid method".into()),
    };
    let (client, base, _jar) = {
        let connection = state
            .0
            .lock()
            .map_err(|_| "Could not read the server connection")?;
        (
            connection.client.clone(),
            connection.base.clone().ok_or("Choose your server first")?,
            {
                #[cfg(desktop)]
                {
                    Some(connection.jar.clone())
                }
                #[cfg(mobile)]
                {
                    None::<std::sync::Arc<reqwest::cookie::Jar>>
                }
            },
        )
    };
    let mut request = client.request(verb, format!("{base}{path}"));
    if let Some(token) = access {
        request = request.bearer_auth(token);
    }
    if let Some(payload) = body {
        request = request.json(&payload);
    }
    let response = request
        .send()
        .await
        .map_err(|_| "Could not connect to the API")?;
    let status = response.status().as_u16();
    #[cfg(desktop)]
    {
        let connection = state
            .0
            .lock()
            .map_err(|_| "Could not read the server connection")?;
        // Ignore responses from a connection replaced while this request was in flight.
        if connection.base.as_deref() == Some(base.as_str())
            && std::sync::Arc::ptr_eq(
                &connection.jar,
                _jar.as_ref().ok_or("Missing session storage")?,
            )
        {
            if route == "/auth/logout" || (route == "/auth/refresh" && status == 401) {
                session::clear(&base)?;
            } else {
                for cookie in response.headers().get_all(reqwest::header::SET_COOKIE) {
                    if let Ok(cookie) = cookie.to_str() {
                        if cookie.starts_with("height_refresh=") {
                            session::save(&base, cookie)?;
                        }
                    }
                }
            }
        }
    }
    let body = response
        .text()
        .await
        .map_err(|_| "Could not read API response")?;
    Ok(ApiResponse { status, body })
}

#[cfg(desktop)]
#[tauri::command]
fn get_server_url(state: State<'_, ApiClient>) -> Result<Option<String>, String> {
    Ok(state
        .0
        .lock()
        .map_err(|_| "Could not read the server connection")?
        .base
        .clone())
}

#[cfg(desktop)]
#[tauri::command]
async fn set_server_url(
    app: tauri::AppHandle,
    state: State<'_, ApiClient>,
    url: String,
) -> Result<String, String> {
    let base = server::normalize(&url)?;
    let jar = std::sync::Arc::new(reqwest::cookie::Jar::default());
    let client = server::client_with_jar(jar.clone())?;
    server::check(&client, &base).await?;
    let mut connection = state
        .0
        .lock()
        .map_err(|_| "Could not change the server connection")?;
    let path = app
        .path()
        .app_config_dir()
        .map_err(|_| "Could not find app configuration")?
        .join("server.json");
    if let Some(previous) = &connection.base {
        session::clear(previous)?;
    }
    session::clear(&base)?;
    server::save(&path, &base)?;
    // A new client has a fresh cookie jar. Never carry a session to a different server.
    *connection = Connection {
        client,
        base: Some(base.clone()),
        jar,
    };
    Ok(base)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(mobile)]
    let builder = {
        let base = option_env!("ALTITUDE_API_URL")
            .unwrap_or("http://127.0.0.1:8080/api")
            .trim_end_matches('/')
            .to_string();
        assert!(
            cfg!(debug_assertions) || base.starts_with("https://"),
            "Set ALTITUDE_API_URL to your HTTPS API URL before building a mobile release"
        );
        builder.manage(ApiClient(Mutex::new(Connection {
            client: server::client().expect("Could not configure API client"),
            base: Some(base),
        })))
    };
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            #[cfg(any(target_os = "linux", target_os = "macos"))]
            if app.config().plugins.0.contains_key("updater") {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
            }
            let path = app.path().app_config_dir()?.join("server.json");
            let base = server::load(&path).unwrap_or(None);
            let jar = std::sync::Arc::new(reqwest::cookie::Jar::default());
            if let Some(base) = &base {
                session::restore(base, &jar).map_err(std::io::Error::other)?;
            }
            app.manage(ApiClient(Mutex::new(Connection {
                client: server::client_with_jar(jar.clone()).map_err(std::io::Error::other)?,
                jar,
                base,
            })));
            if let Err(error) = app_icon::initialize(app.handle()) {
                eprintln!("Could not restore the app icon: {error}");
            }
            if let Err(error) = setup_tray(app.handle()) {
                eprintln!("Could not start the system tray: {error}");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" && window.app_handle().tray_by_id("altitude").is_some()
                {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            api_request,
            get_server_url,
            set_server_url,
            app_icon::get_app_icon,
            app_icon::set_app_icon
        ]);
    #[cfg(mobile)]
    let builder = builder.invoke_handler(tauri::generate_handler![api_request]);
    builder
        .run(tauri::generate_context!())
        .expect("Could not start Altitude");
}

#[cfg(desktop)]
fn setup_tray(app: &tauri::AppHandle) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem};
    use tauri::tray::TrayIconBuilder;

    let open = MenuItem::with_id(app, "open-altitude", "Open Altitude", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit-altitude", "Quit Altitude", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    let mut tray = TrayIconBuilder::with_id("altitude")
        .menu(&menu)
        .tooltip("Altitude")
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open-altitude" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }
            "quit-altitude" => app.exit(0),
            _ => {}
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}
