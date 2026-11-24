import { useEffect, useRef } from "react";

export type KeyboardShortcut = {
  key: string;
  shift?: boolean;
  super?: boolean;
  allowInInput?: boolean;
  allowInMenu?: boolean;
  enabled?: boolean;
  run: () => void;
};

/** Super is Command on macOS and Control elsewhere. Ignore repeats and composition. */
export function useKeyboardShortcuts(shortcuts: KeyboardShortcut[]) {
  const current = useRef(shortcuts);
  current.current = shortcuts;
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.altKey ||
        document.querySelector("dialog[open]")
      )
        return;
      const mac = /Mac|iPhone|iPad/.test(navigator.platform);
      const editing =
        event.target instanceof Element &&
        !!event.target.closest(
          'input, textarea, select, [contenteditable="true"]',
        );
      const shortcut = current.current.find(
        (item) =>
          item.enabled !== false &&
          (!document.querySelector(".popup-menu") || item.allowInMenu) &&
          ((item.super ?? true)
            ? mac
              ? event.metaKey && !event.ctrlKey
              : event.ctrlKey && !event.metaKey
            : !event.metaKey && !event.ctrlKey) &&
          item.key.toLowerCase() === event.key.toLowerCase() &&
          !!item.shift === event.shiftKey &&
          (!editing || item.allowInInput),
      );
      if (!shortcut) return;
      event.preventDefault();
      shortcut.run();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);
}
