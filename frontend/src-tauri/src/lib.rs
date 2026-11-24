#[cfg(desktop)]
mod app_icon;
use serde::Serialize;
use tauri::State;

struct ApiClient {
    client: reqwest::Client,
    base: String,
}
#[derive(Serialize)]
struct ApiResponse {
    status: u16,
    body: String,
}

// Native cookie storage stays in Rust memory. No refresh secret crosses into JavaScript.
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
    let mut request = state
        .client
        .request(verb, format!("{}{}", state.base, path));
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
    let body = response
        .text()
        .await
        .map_err(|_| "Could not read API response")?;
    Ok(ApiResponse { status, body })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let base = option_env!("ALTITUDE_API_URL")
        .unwrap_or("http://127.0.0.1:8080/api")
        .trim_end_matches('/')
        .to_string();
    assert!(
        cfg!(debug_assertions) || base.starts_with("https://"),
        "Set ALTITUDE_API_URL to your HTTPS API URL before building a release"
    );
    let client = reqwest::Client::builder()
        .cookie_store(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .expect("Could not configure API client");
    let builder = tauri::Builder::default().manage(ApiClient { client, base });
    #[cfg(desktop)]
    let builder = builder
        .setup(|app| {
            if let Err(error) = app_icon::initialize(app.handle()) {
                eprintln!("Could not restore the app icon: {error}");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            api_request,
            app_icon::get_app_icon,
            app_icon::set_app_icon
        ]);
    #[cfg(mobile)]
    let builder = builder.invoke_handler(tauri::generate_handler![api_request]);
    builder
        .run(tauri::generate_context!())
        .expect("Could not start Altitude");
}
