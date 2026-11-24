/** Copy existing device preferences once; keep the originals for older clients. */
export function migrateBrandPreferences() {
  try {
    const legacyPrefix = "capstone.";
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(legacyPrefix)) continue;
      const next = `altitude.${key.slice(legacyPrefix.length)}`;
      const value = localStorage.getItem(key);
      if (localStorage.getItem(next) === null && value !== null)
        localStorage.setItem(next, value);
    }
  } catch {
    // Storage can be unavailable; the app continues with its normal defaults.
  }
}
