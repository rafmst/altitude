import { useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { Button } from "../atoms/Button";

let updateInProgress = false;
let installedVersion: string | undefined;

export function DesktopUpdates() {
  const [availableVersion, setAvailableVersion] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(
    installedVersion ? `Version ${installedVersion} installed. Reopen Altitude to finish.` : "",
  );

  async function runUpdate(confirmedVersion?: string) {
    if (installedVersion) {
      setMessage(`Version ${installedVersion} installed. Reopen Altitude to finish.`);
      return;
    }
    if (updateInProgress) {
      setMessage("An update operation is already in progress.");
      return;
    }

    updateInProgress = true;
    setBusy(true);
    setMessage(confirmedVersion ? "Preparing update…" : "Checking for updates…");
    let update: Update | null = null;
    try {
      update = await check({ timeout: 15_000 });
      if (!update) {
        setAvailableVersion(undefined);
        setMessage("Altitude is up to date.");
      } else if (update.version !== confirmedVersion) {
        setAvailableVersion(update.version);
        setMessage(`Version ${update.version} is available.`);
      } else {
        setMessage(`Downloading and installing version ${update.version}…`);
        await update.downloadAndInstall(undefined, { timeout: 300_000 });
        installedVersion = update.version;
        setAvailableVersion(undefined);
        setMessage(`Version ${update.version} installed. Reopen Altitude to finish.`);
      }
    } catch (error) {
      console.error("Desktop update failed", error);
      setMessage(
        confirmedVersion
          ? "Could not install the update. Check your connection and make sure Altitude is in a writable location, then try again."
          : "Could not check for updates. Check your connection and try again.",
      );
    } finally {
      try {
        await update?.close();
      } catch (error) {
        console.error("Could not release the update resource", error);
      }
      updateInProgress = false;
      setBusy(false);
    }
  }

  return (
    <div className="settings-option">
      <div>
        <strong>Updates</strong>
        <p role="status">{message}</p>
      </div>
      <Button
        disabled={busy || Boolean(installedVersion)}
        onClick={() => void runUpdate(availableVersion)}
      >
        {availableVersion ? "Install update" : "Check for updates"}
      </Button>
    </div>
  );
}
