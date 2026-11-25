use reqwest::{cookie::Jar, Url};
use std::sync::Arc;

fn entry(base: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new("com.altitude.session", base)
        .map_err(|_| "Could not open secure session storage".into())
}

pub fn clear(base: &str) -> Result<(), String> {
    clear_entry(&entry(base)?)
}

fn clear_entry(entry: &keyring::Entry) -> Result<(), String> {
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("Could not clear the saved session".into()),
    }
}

pub fn restore(base: &str, jar: &Arc<Jar>) -> Result<(), String> {
    restore_entry(base, jar, &entry(base)?)
}

fn restore_entry(base: &str, jar: &Arc<Jar>, entry: &keyring::Entry) -> Result<(), String> {
    match entry.get_password() {
        Ok(cookie) => {
            let url =
                Url::parse(&format!("{base}/auth/refresh")).map_err(|_| "Invalid server URL")?;
            jar.add_cookie_str(&cookie, &url);
            Ok(())
        }
        Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("Could not restore the saved session".into()),
    }
}

pub fn save(base: &str, cookie: &str) -> Result<(), String> {
    entry(base)?
        .set_password(cookie)
        .map_err(|_| "Could not securely save the session".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use reqwest::cookie::CookieStore;

    #[test]
    fn restored_cookie_preserves_scope_and_expiration() {
        let entry =
            keyring::Entry::new_with_credential(Box::new(keyring::mock::MockCredential::default()));
        let jar = Arc::new(Jar::default());
        let refresh = Url::parse("https://one.example/api/auth/refresh").unwrap();
        entry.set_password("height_refresh=test; Path=/api/auth; Expires=Wed, 01 Jan 2098 00:00:00 GMT; Secure; HttpOnly; SameSite=Strict").unwrap();
        restore_entry("https://one.example/api", &jar, &entry).unwrap();
        assert_eq!(jar.cookies(&refresh).unwrap(), "height_refresh=test");
        for url in [
            "https://two.example/api/auth/refresh",
            "https://one.example/api/tasks",
            "http://one.example/api/auth/refresh",
        ] {
            assert!(jar.cookies(&Url::parse(url).unwrap()).is_none());
        }
        jar.add_cookie_str(
            "height_refresh=expired; Path=/api/auth; Expires=Sat, 01 Jan 2000 00:00:00 GMT",
            &refresh,
        );
        assert!(jar.cookies(&refresh).is_none());
        clear_entry(&entry).unwrap();
        clear_entry(&entry).unwrap();
        let fresh_jar = Arc::new(Jar::default());
        restore_entry("https://one.example/api", &fresh_jar, &entry).unwrap();
        assert!(fresh_jar.cookies(&refresh).is_none());
    }

    #[test]
    fn credential_errors_are_reported_without_exposing_secrets() {
        let entry =
            keyring::Entry::new_with_credential(Box::new(keyring::mock::MockCredential::default()));
        let mock = entry
            .get_credential()
            .downcast_ref::<keyring::mock::MockCredential>()
            .unwrap();
        mock.set_error(keyring::Error::Invalid("secret".into(), "private".into()));
        assert_eq!(
            restore_entry("https://one.example/api", &Arc::new(Jar::default()), &entry)
                .unwrap_err(),
            "Could not restore the saved session"
        );
        mock.set_error(keyring::Error::Invalid("secret".into(), "private".into()));
        assert_eq!(
            clear_entry(&entry).unwrap_err(),
            "Could not clear the saved session"
        );
    }
}
