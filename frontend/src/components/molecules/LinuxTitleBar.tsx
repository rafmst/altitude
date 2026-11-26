import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X } from "../atoms/AppIcons";

export function LinuxTitleBar() {
  const appWindow = getCurrentWindow();

  function runWindowAction(action: "minimize" | "toggleMaximize" | "close") {
    void appWindow[action]().catch((error: unknown) => {
      console.error(`Window action ${action} failed`, error);
    });
  }

  return (
    <div className="linux-title-bar">
      <div
        className="linux-title-bar-drag"
        data-tauri-drag-region
        aria-hidden="true"
      />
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
    </div>
  );
}
