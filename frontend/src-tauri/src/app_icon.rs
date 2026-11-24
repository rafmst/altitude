static ICON_CHANGE_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
use serde::{Deserialize, Serialize};
use tauri::Manager;

#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "kebab-case")]
pub enum AppIcon {
    #[default]
    DarkColour,
    WhiteColour,
    DarkWhite,
    WhiteBlack,
}
impl AppIcon {
    fn png(self) -> &'static [u8] {
        match self {
            Self::DarkColour => include_bytes!("../icon-variants/dark-colour.png"),
            Self::WhiteColour => include_bytes!("../icon-variants/white-colour.png"),
            Self::DarkWhite => include_bytes!("../icon-variants/dark-white.png"),
            Self::WhiteBlack => include_bytes!("../icon-variants/white-black.png"),
        }
    }
}

fn preference_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|p| p.join("app-icon.json"))
        .map_err(|e| e.to_string())
}
fn load(app: &tauri::AppHandle) -> Result<AppIcon, String> {
    load_path(&preference_path(app)?)
}
fn load_path(path: &std::path::Path) -> Result<AppIcon, String> {
    match std::fs::read(path) {
        Ok(bytes) => Ok(serde_json::from_slice(&bytes).unwrap_or_default()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(AppIcon::default()),
        Err(e) => Err(format!("Could not read the saved app icon: {e}")),
    }
}
fn save(app: &tauri::AppHandle, icon: AppIcon) -> Result<(), String> {
    save_path(&preference_path(app)?, icon)
}
fn save_path(path: &std::path::Path, icon: AppIcon) -> Result<(), String> {
    let directory = path.parent().ok_or("Invalid app configuration directory")?;
    std::fs::create_dir_all(directory).map_err(|e| e.to_string())?;
    let temporary = path.with_extension("tmp");
    std::fs::write(
        &temporary,
        serde_json::to_vec(&icon).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    std::fs::rename(temporary, path).map_err(|e| format!("Could not save the app icon: {e}"))
}

#[cfg(target_os = "macos")]
fn set_dock_icon(icon: AppIcon, mtm: objc2::MainThreadMarker) -> Result<(), String> {
    use objc2::AllocAnyThread;
    use objc2_app_kit::{NSApplication, NSImage};
    let data = objc2_foundation::NSData::with_bytes(icon.png());
    let image =
        NSImage::initWithData(NSImage::alloc(), &data).ok_or("Could not decode the app icon")?;
    // SAFETY: AppKit is accessed on its main thread, and NSApplication retains the image.
    unsafe {
        NSApplication::sharedApplication(mtm).setApplicationIconImage(Some(&image));
    }
    Ok(())
}
fn apply(app: &tauri::AppHandle, icon: AppIcon) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        if let Some(mtm) = objc2::MainThreadMarker::new() {
            return set_dock_icon(icon, mtm);
        }
        let (send, receive) = std::sync::mpsc::sync_channel(1);
        app.run_on_main_thread(move || {
            let result = objc2::MainThreadMarker::new()
                .ok_or_else(|| "App icon requires the main thread".to_string())
                .and_then(|mtm| set_dock_icon(icon, mtm));
            let _ = send.send(result);
        })
        .map_err(|e| e.to_string())?;
        receive.recv().map_err(|e| e.to_string())?
    }
    #[cfg(not(target_os = "macos"))]
    {
        for window in app.webview_windows().values() {
            window
                .set_icon(tauri::image::Image::from_bytes(icon.png()).map_err(|e| e.to_string())?)
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}

pub fn initialize(app: &tauri::AppHandle) -> Result<(), String> {
    apply(app, load(app).unwrap_or_default())
}

#[tauri::command]
pub fn get_app_icon(app: tauri::AppHandle) -> Result<AppIcon, String> {
    load(&app)
}

#[tauri::command]
pub async fn set_app_icon(app: tauri::AppHandle, icon: AppIcon) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = ICON_CHANGE_LOCK
            .lock()
            .map_err(|_| "Could not change the app icon")?;
        let previous = load(&app).unwrap_or_default();
        apply(&app, icon)?;
        if let Err(error) = save(&app, icon) {
            let _ = apply(&app, previous);
            return Err(error);
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn restores_selection_and_handles_missing_or_invalid_preferences() {
        let folder = std::env::temp_dir().join(format!(
            "altitude-icon-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let file = folder.join("app-icon.json");
        assert_eq!(load_path(&file).unwrap(), AppIcon::DarkColour);
        save_path(&file, AppIcon::DarkWhite).unwrap();
        assert_eq!(load_path(&file).unwrap(), AppIcon::DarkWhite);
        save_path(&file, AppIcon::WhiteBlack).unwrap();
        assert_eq!(load_path(&file).unwrap(), AppIcon::WhiteBlack);
        std::fs::write(&file, "invalid preference").unwrap();
        assert_eq!(load_path(&file).unwrap(), AppIcon::DarkColour);
        std::fs::remove_dir_all(folder).unwrap();
    }
    #[test]
    fn accepts_only_shipped_icons_and_decodes_each_asset() {
        assert!(serde_json::from_str::<AppIcon>("\"../../file\"").is_err());
        for (id, icon) in [
            ("dark-colour", AppIcon::DarkColour),
            ("white-colour", AppIcon::WhiteColour),
            ("dark-white", AppIcon::DarkWhite),
            ("white-black", AppIcon::WhiteBlack),
        ] {
            assert_eq!(
                serde_json::from_str::<AppIcon>(&format!("\"{id}\"")).unwrap(),
                icon
            );
            let image = tauri::image::Image::from_bytes(icon.png()).unwrap();
            assert_eq!((image.width(), image.height()), (1024, 1024));
        }
        assert_eq!(AppIcon::default(), AppIcon::DarkColour);
    }
}
