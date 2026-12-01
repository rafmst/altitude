import { useState } from "react";
import {
  desktopInstallError,
  getInstalledDesktopVersion,
  runDesktopUpdate,
} from "../../lib/desktopUpdates";
import { Button } from "../atoms/Button";

export function DesktopUpdates() {
  const installedVersion = getInstalledDesktopVersion();
  const [availableVersion, setAvailableVersion] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(
    installedVersion ? `Version ${installedVersion} installed. Reopen Altitude to finish.` : "",
  );

  async function runUpdate(confirmedVersion?: string) {
    setBusy(true);
    setMessage(
      confirmedVersion
        ? `Preparing to install version ${confirmedVersion}…`
        : "Checking for updates…",
    );
    try {
      const result = await runDesktopUpdate(confirmedVersion);
      if (!result) {
        setAvailableVersion(undefined);
        setMessage("Altitude is up to date.");
      } else if (result.installed) {
        setAvailableVersion(undefined);
        setMessage(`Version ${result.version} installed. Reopen Altitude to finish.`);
      } else {
        setAvailableVersion(result.version);
        setMessage(`Version ${result.version} is available.`);
      }
    } catch (error) {
      console.error("Desktop update failed", error);
      setMessage(
        confirmedVersion
          ? desktopInstallError
          : "Could not check for updates. Check your connection and try again.",
      );
    } finally {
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
