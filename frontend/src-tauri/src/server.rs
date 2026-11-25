use std::path::Path;

pub fn normalize(input: &str) -> Result<String, String> {
    let mut url = reqwest::Url::parse(input.trim())
        .map_err(|_| "Enter a complete server URL, including http:// or https://.".to_string())?;
    if !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err("Use a server URL without credentials, a query, or a fragment.".into());
    }
    if !matches!(url.scheme(), "http" | "https") {
        return Err("Use an HTTP or HTTPS server address.".into());
    }
    if url.host_str().is_none() {
        return Err("Enter a valid server hostname.".into());
    }
    let path = url.path().trim_end_matches('/');
    if path != "" && path != "/api" {
        return Err("Use the Altitude server address, optionally ending in /api.".into());
    }
    url.set_path("/api");
    Ok(url.to_string())
}

#[cfg(any(mobile, test))]
pub fn client() -> Result<reqwest::Client, String> {
    client_with_jar(std::sync::Arc::new(reqwest::cookie::Jar::default()))
}

pub fn client_with_jar(
    jar: std::sync::Arc<reqwest::cookie::Jar>,
) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .cookie_provider(jar)
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|_| "Could not configure the server connection.".into())
}

pub fn load(path: &Path) -> Result<Option<String>, String> {
    match std::fs::read(path) {
        Ok(bytes) => {
            let url: String = serde_json::from_slice(&bytes).map_err(|_| {
                "The saved server URL is invalid. Choose your server again.".to_string()
            })?;
            normalize(&url).map(Some)
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err("Could not read the saved server URL.".into()),
    }
}

pub fn save(path: &Path, base: &str) -> Result<(), String> {
    let parent = path.parent().ok_or("Invalid configuration directory.")?;
    std::fs::create_dir_all(parent)
        .map_err(|_| "Could not create the app configuration directory.")?;
    let temp = path.with_extension("tmp");
    std::fs::write(
        &temp,
        serde_json::to_vec(base).map_err(|_| "Could not encode the server URL.")?,
    )
    .map_err(|_| "Could not save the server URL.")?;
    std::fs::rename(&temp, path).map_err(|_| "Could not save the server URL.".to_string())
}

pub async fn check(client: &reqwest::Client, base: &str) -> Result<(), String> {
    let response = client
        .get(format!("{base}/health"))
        .send()
        .await
        .map_err(|_| {
            "Could not connect. Check the address, port, and network connection (and certificate trust if using HTTPS)."
                .to_string()
        })?;
    if response.status().is_redirection() || matches!(response.status().as_u16(), 401 | 403) {
        return Err("The server requires another login. On Umbrel, allow /api/* through its app login gate; Altitude still requires your account login.".into());
    }
    if !response.status().is_success() {
        return Err(
            "The server is not ready. Check that Altitude and its database are running.".into(),
        );
    }
    let health: serde_json::Value = response.json().await
        .map_err(|_| "This address did not return the Altitude API. Check the app port and any Umbrel login gate.".to_string())?;
    if health.get("status").and_then(|value| value.as_str()) != Some("ok") {
        return Err("This address did not return a healthy Altitude API.".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn accepts_server_origins_and_api_urls() {
        for input in [
            "https://server.example:8788",
            " https://server.example:8788/api/ ",
        ] {
            assert_eq!(normalize(input).unwrap(), "https://server.example:8788/api");
        }
        assert_eq!(
            normalize("http://127.0.0.1:8080").unwrap(),
            "http://127.0.0.1:8080/api"
        );
    }
    #[test]
    fn rejects_unsafe_or_ambiguous_addresses() {
        for input in [
            "server.example",
            "ftp://server.example",
            "https://user:pass@server.example",
            "https://server.example?token=secret",
            "https://server.example#path",
            "https://server.example/other",
            "https://server.example/api/tasks",
        ] {
            assert!(normalize(input).is_err(), "accepted {input}");
        }
        assert_eq!(
            normalize("http://192.168.1.10:8080").unwrap(),
            "http://192.168.1.10:8080/api"
        );
        assert_eq!(
            normalize("http://server.long-shiner.ts.net:8788").unwrap(),
            "http://server.long-shiner.ts.net:8788/api"
        );
    }
    #[test]
    fn probes_http_and_rejects_login_pages_or_redirects() {
        use std::io::{Read, Write};
        for (status, body, valid) in [
            ("200 OK", r#"{"status":"ok"}"#, true),
            ("200 OK", "<html>Umbrel login</html>", false),
            ("302 Found", "", false),
            ("503 Unavailable", r#"{"status":"error"}"#, false),
        ] {
            let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            let base = format!("http://{}/api", listener.local_addr().unwrap());
            let handler = std::thread::spawn(move || {
                let (mut stream, _) = listener.accept().unwrap();
                stream
                    .set_read_timeout(Some(std::time::Duration::from_secs(10)))
                    .unwrap();
                let mut request = [0; 2048];
                let count = stream.read(&mut request).unwrap();
                assert!(String::from_utf8_lossy(&request[..count]).starts_with("GET /api/health "));
                write!(stream, "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\nLocation: /login\r\n\r\n{body}", body.len()).unwrap();
            });
            let result = tauri::async_runtime::block_on(check(&client().unwrap(), &base));
            handler.join().unwrap();
            assert_eq!(
                result.is_ok(),
                valid,
                "unexpected probe result for {status}"
            );
        }
    }

    #[test]
    fn persists_only_the_url_and_reports_invalid_preferences() {
        let dir = std::env::temp_dir().join(format!(
            "altitude-server-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let path = dir.join("server.json");
        assert_eq!(load(&path).unwrap(), None);
        save(&path, "https://server.example/api").unwrap();
        assert_eq!(
            load(&path).unwrap(),
            Some("https://server.example/api".into())
        );
        std::fs::write(&path, "bad config").unwrap();
        assert!(load(&path).is_err());
        std::fs::remove_dir_all(dir).unwrap();
    }
}
