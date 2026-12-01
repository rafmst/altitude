import { savedBrowserIcon, updateFavicon } from "./constants/appIcons";
import React from "react";
import ReactDOM from "react-dom/client";
import { isTauri } from "@tauri-apps/api/core";
import { DesktopConnection } from "./components/organisms/DesktopConnection";
import { StartupUpdatePrompt } from "./components/molecules/StartupUpdatePrompt";
import { LinuxTitleBar } from "./components/molecules/LinuxTitleBar";
import { migrateBrandPreferences } from "./branding";
import { detectPlatform } from "./lib/platform";
import "./style.css";
migrateBrandPreferences();
if (!isTauri()) updateFavicon(savedBrowserIcon());
const platform = detectPlatform(navigator);
document.documentElement.dataset.platform = platform;
const macWindow = isTauri() && platform === "macos";
const linuxWindow = isTauri() && platform === "linux";
document.documentElement.classList.toggle("mac-window", macWindow);
document.documentElement.classList.toggle("linux-window", linuxWindow);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {linuxWindow && <LinuxTitleBar />}
    {macWindow && (
      <div
        className="window-drag-region"
        data-tauri-drag-region
        aria-hidden="true"
      />
    )}
    <DesktopConnection />
    {(macWindow || linuxWindow) && import.meta.env.VITE_DESKTOP_UPDATES === "true" && (
      <StartupUpdatePrompt />
    )}
  </React.StrictMode>,
);
