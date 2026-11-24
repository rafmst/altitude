import { savedBrowserIcon, updateFavicon } from "./constants/appIcons";
import React from "react";
import ReactDOM from "react-dom/client";
import { isTauri } from "@tauri-apps/api/core";
import { DesktopConnection } from "./components/organisms/DesktopConnection";
import { migrateBrandPreferences } from "./branding";
import { detectPlatform } from "./lib/platform";
import "./style.css";
migrateBrandPreferences();
if (!isTauri()) updateFavicon(savedBrowserIcon());
const platform = detectPlatform(navigator);
document.documentElement.dataset.platform = platform;
const macWindow = isTauri() && platform === "macos";
document.documentElement.classList.toggle("mac-window", macWindow);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {macWindow && (
      <div
        className="window-drag-region"
        data-tauri-drag-region
        aria-hidden="true"
      />
    )}
    <DesktopConnection />
  </React.StrictMode>,
);
