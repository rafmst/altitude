import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";

import {
  icons,
  defaultIcon,
  isAppIcon,
  savedBrowserIcon,
  updateFavicon,
  type AppIcon,
} from "../../constants/appIcons";

export function AppIconSelector() {
  const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
  const native = isTauri() && !mobile;
  const [value, setValue] = useState<AppIcon>(
    native ? defaultIcon : savedBrowserIcon,
  );
  const [busy, setBusy] = useState(native);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!native) return;
    let active = true;
    invoke<unknown>("get_app_icon")
      .then((saved) => {
        if (active && isAppIcon(saved)) setValue(saved);
      })
      .catch(() => {
        if (active)
          setError("Could not read your saved icon. Try choosing it again.");
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
    // The native preference is loaded once; browser changes are applied on selection.
  }, [native]);
  async function choose(icon: AppIcon) {
    if (busy || icon === value) return;
    setBusy(true);
    setError("");
    try {
      if (native) await invoke("set_app_icon", { icon });
      else {
        localStorage.setItem("altitude.appIcon", icon);
        updateFavicon(icon);
      }
      setValue(icon);
    } catch {
      setError("Could not change the app icon. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  if (isTauri() && mobile) return null;
  return (
    <section className="app-icon-settings" aria-labelledby="app-icon-heading">
      <h2 id="app-icon-heading">App icon</h2>
      <p className="settings-intro">Choose the icon for this device.</p>
      <div
        className="app-icon-options"
        role="group"
        aria-label="App icon"
        aria-busy={busy}
      >
        {icons.map((icon) => (
          <button
            key={icon.id}
            type="button"
            className="app-icon-option"
            aria-pressed={value === icon.id}
            disabled={busy}
            onClick={() => void choose(icon.id)}
          >
            <img
              src={`/icons/options/${icon.id}.png`}
              width="88"
              height="88"
              alt=""
            />
            <strong>{icon.label}</strong>
            <span>
              {value === icon.id ? "Selected" : icon.description || "\u00a0"}
            </span>
          </button>
        ))}
      </div>
      {error && (
        <p className="app-icon-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
