import { useEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X } from "../atoms/AppIcons";

function runWindowAction(
  action: "minimize" | "toggleMaximize" | "close" | "startDragging",
) {
  const appWindow = getCurrentWindow();
  void appWindow[action]().catch((error: unknown) => {
    console.error(`Window action ${action} failed`, error);
  });
}

export function LinuxTitleBar() {
  useEffect(() => {
    function handleMouseDown(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.clientY >= 50 ||
        (event.detail !== 1 && event.detail !== 2) ||
        !(event.target instanceof Element) ||
        event.target.closest(
          "button, a[href], input, select, textarea, label, summary, [contenteditable], [tabindex], [draggable=true], [data-tauri-drag-region=false]",
        )
      ) {
        return;
      }

      event.preventDefault();
      runWindowAction(event.detail === 2 ? "toggleMaximize" : "startDragging");
    }

    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, []);

  return (
    <div
      className="linux-window-controls"
      role="group"
      aria-label="Window controls"
    >
      <button
        type="button"
        aria-label="Minimize"
        title="Minimize"
        onClick={() => runWindowAction("minimize")}
      >
        <Minus size={14} />
      </button>
      <button
        type="button"
        aria-label="Maximize or restore"
        title="Maximize or restore"
        onClick={() => runWindowAction("toggleMaximize")}
      >
        <Square size={14} />
      </button>
      <button
        type="button"
        aria-label="Close window"
        title="Close window"
        onClick={() => runWindowAction("close")}
      >
        <X size={14} />
      </button>
    </div>
  );
}
