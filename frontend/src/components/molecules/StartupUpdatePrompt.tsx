import { useEffect, useState } from "react";
import { desktopInstallError, runDesktopUpdate } from "../../lib/desktopUpdates";
import { ConfirmationModal } from "./ConfirmationModal";

let startupCheck: Promise<string | undefined> | undefined;

export function StartupUpdatePrompt() {
  const [version, setVersion] = useState<string>();
  const [notice, setNotice] = useState<{ title: string; description: string }>();

  useEffect(() => {
    let active = true;
    // React Strict Mode replays effects. Both runs share the same startup check.
    startupCheck ??= runDesktopUpdate()
      .then((result) => (result?.installed === false ? result.version : undefined))
      .catch((error) => {
        console.error("Could not check for desktop updates on startup", error);
        return undefined;
      });
    void startupCheck.then((availableVersion) => {
      if (active) setVersion(availableVersion);
    });
    return () => {
      active = false;
    };
  }, []);

  async function installUpdate(confirmedVersion: string) {
    try {
      const result = await runDesktopUpdate(confirmedVersion);
      if (!result) {
        setNotice({
          title: "Altitude is up to date",
          description: "No update is currently available.",
        });
      } else if (result.installed) {
        setNotice({
          title: "Update installed",
          description: `Version ${result.version} is installed. Reopen Altitude to finish.`,
        });
      } else {
        setVersion(result.version);
        return;
      }
      setVersion(undefined);
    } catch (error) {
      console.error("Desktop update failed", error);
      throw new Error(desktopInstallError);
    }
  }

  if (version) {
    return (
      <ConfirmationModal
        key={version}
        title="Update available"
        description={`Altitude ${version} is available. Would you like to install it now?`}
        confirmLabel="Install update"
        cancelLabel="Later"
        busyLabel="Installing…"
        onConfirm={() => installUpdate(version)}
        onCancel={() => setVersion(undefined)}
      />
    );
  }

  if (notice) {
    return (
      <ConfirmationModal
        key="update-notice"
        title={notice.title}
        description={notice.description}
        confirmLabel="OK"
        cancelLabel={null}
        initialFocus="confirm"
        onConfirm={() => setNotice(undefined)}
        onCancel={() => setNotice(undefined)}
      />
    );
  }

  return null;
}
