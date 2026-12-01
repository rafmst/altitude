import { useServerConnection } from "../../lib/serverConnection";
import { isTauri } from "@tauri-apps/api/core";
import { AppIconSelector } from "../molecules/AppIconSelector";
import { DesktopUpdates } from "../molecules/DesktopUpdates";
import { SecuritySettings } from "./SecuritySettings";
import { settingsMenus } from "../../constants/settingsNavigation";
import { Button } from "../atoms/Button";
import { ShortcutHint } from "../atoms/ShortcutHint";
import { AccountSettings } from "./AccountSettings";
import {
  AppearanceSelector,
  type AppTheme,
} from "../molecules/AppearanceSelector";
import { SettingsLayout } from "./SettingsLayout";
import type { UserProfile } from "../../types";
import { version } from "../../../package.json";

export function AppSettings({
  section,
  onSection,
  workspaceName,
  canShareWorkspace,
  theme,
  onTheme,
  onProfileSaved,
  sidebarWidth,
  user,
  showTaskIds,
  onShowTaskIds,
  sidebarHidden,
  onSidebarHidden,
  onResetSidebar,
  onBack,
  onSignOut,
}: {
  section: string;
  onSection: (section: string) => void;
  workspaceName?: string;
  canShareWorkspace: boolean;
  theme: AppTheme;
  onTheme: (theme: AppTheme) => void;
  onProfileSaved: (profile: UserProfile) => void;
  sidebarWidth: number;
  user?: UserProfile;
  showTaskIds: boolean;
  onShowTaskIds: (value: boolean) => void;
  sidebarHidden: boolean;
  onSidebarHidden: (value: boolean) => void;
  onResetSidebar: () => void;
  onBack: () => void;
  onSignOut: () => Promise<void>;
}) {
  const server = useServerConnection();
  const shortcuts = [
    { label: "Open workspace selector", key: "P", super: true, shift: true },
    {
      label: "Switch to workspace 1–9 (0 for the tenth)",
      key: "1–9 / 0",
      super: true,
    },
    { label: "Open hovered task details", key: "Q" },
    { label: "Edit hovered task", key: "E" },
    { label: "Duplicate selected or hovered tasks", key: "D" },
    { label: "Delete selected or hovered tasks", key: "C" },
    { label: "Close a menu or dialog", key: "Esc" },
  ];
  return (
    <SettingsLayout
      sidebarWidth={sidebarWidth}
      title="Settings"
      subtitle="Preferences and workspace"
      menus={settingsMenus(workspaceName, canShareWorkspace)}
      section={section}
      onSection={onSection}
      onBack={onBack}
    >
      {section === "general" && (
        <>
          <p className="settings-intro">
            Make the task view feel right for you. Preferences are saved on this
            device.
          </p>
          {server && (
            <section className="settings-card" aria-label="Server connection">
              <div className="settings-option">
                <div>
                  <strong>Server</strong>
                  <p className="server-address">
                    {server.url.replace(/\/api$/, "")}
                  </p>
                </div>
                <Button onClick={server.changeServer}>Change server</Button>
              </div>
            </section>
          )}
          <section className="settings-card">
            <label className="settings-option">
              <div>
                <strong>Task IDs</strong>
                <p>Show a task’s reference number beside its title.</p>
              </div>
              <input
                type="checkbox"
                checked={showTaskIds}
                onChange={(event) => onShowTaskIds(event.target.checked)}
              />
            </label>
            <label className="settings-option">
              <div>
                <strong>Hide task sidebar</strong>
                <p>
                  Give your tasks more room. You can reopen it from the header.
                </p>
              </div>
              <input
                type="checkbox"
                checked={sidebarHidden}
                onChange={(event) => onSidebarHidden(event.target.checked)}
              />
            </label>
            <div className="settings-option">
              <div>
                <strong>Sidebar width</strong>
                <p>Restore the default width of the task sidebar.</p>
              </div>
              <Button onClick={onResetSidebar}>Reset width</Button>
            </div>
          </section>
        </>
      )}
      {section === "appearance" && (
        <>
          <p className="settings-intro">
            Choose the look that feels right. Your theme is saved on this
            device.
          </p>
          <AppearanceSelector value={theme} onChange={onTheme} />
          <AppIconSelector />
        </>
      )}
      {section === "shortcuts" && (
        <>
          <p className="settings-intro">
            Move through your work without leaving the keyboard. Task shortcuts
            stay inactive while you type.
          </p>
          <section className="settings-card">
            {shortcuts.map((shortcut) => (
              <div className="settings-shortcut" key={shortcut.label}>
                <span>{shortcut.label}</span>
                <ShortcutHint shortcut={shortcut} />
              </div>
            ))}
          </section>
          <section className="settings-card">
            <h2>Task selection</h2>
            <p>
              Shift-click to select a range or extend your selection.
              Command-click on Mac, or Ctrl-click elsewhere, toggles individual
              tasks. Click outside to clear your selection.
            </p>
          </section>
        </>
      )}
      {section === "about" && (
        <>
          <p className="settings-intro">
            A personal space for lists and tasks.
          </p>
          <section className="settings-card" aria-label="App information">
            <h2>Altitude</h2>
            <div className="settings-option">
              <strong>Version</strong>
              <span>{version}</span>
            </div>
            {isTauri() && import.meta.env.VITE_DESKTOP_UPDATES === "true" && (
              <DesktopUpdates />
            )}
          </section>
        </>
      )}
      {section === "account" && user && (
        <AccountSettings
          key={user.id}
          user={user}
          onSaved={onProfileSaved}
          onSignOut={onSignOut}
        />
      )}
      {section === "security" && user && <SecuritySettings key={user.id} />}
    </SettingsLayout>
  );
}
