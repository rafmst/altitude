/** Command on macOS, Control on other platforms. */
export function isSuperPressed(event: {
  metaKey: boolean;
  ctrlKey: boolean;
}): boolean {
  return /Mac|iPhone|iPad/.test(navigator.platform)
    ? event.metaKey
    : event.ctrlKey;
}
