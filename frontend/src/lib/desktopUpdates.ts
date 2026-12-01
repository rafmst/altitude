import { check, type Update } from "@tauri-apps/plugin-updater";

let updateInProgress = false;
let installedVersion: string | undefined;

export function getInstalledDesktopVersion() {
  return installedVersion;
}

export async function runDesktopUpdate(confirmedVersion?: string) {
  if (installedVersion) return { version: installedVersion, installed: true };
  if (updateInProgress) throw new Error("An update operation is already in progress.");

  updateInProgress = true;
  let update: Update | null = null;
  try {
    update = await check({ timeout: 15_000 });
    if (!update) return null;

    // Never install a version the user has not agreed to.
    if (update.version !== confirmedVersion) {
      return { version: update.version, installed: false };
    }
    await update.downloadAndInstall(undefined, { timeout: 300_000 });
    installedVersion = update.version;
    return { version: installedVersion, installed: true };
  } finally {
    try {
      await update?.close();
    } catch (error) {
      console.error("Could not release the update resource", error);
    }
    updateInProgress = false;
  }
}

export const desktopInstallError =
  "Could not install the update. Check your connection and make sure Altitude is in a writable location, then try again.";
