import { settingsMenus } from "../../constants/settingsNavigation";
import { useState } from "react";
import { Button } from "../atoms/Button";
import { ListIcon } from "../atoms/ListIcon";
import { ConfirmationModal } from "../molecules/ConfirmationModal";
import { ShareWorkspace } from "./WorkspaceInvitations";
import { WorkspaceMembers } from "./WorkspaceMembers";
import { SettingsLayout } from "./SettingsLayout";
import { listColors } from "../../constants/listAppearance";
import type { TaskList, WorkspaceInfo } from "../../types";

export function WorkspaceSettings({
  section,
  onSection,
  sidebarWidth,
  workspace,
  currentUserId,
  lists,
  taskCount,
  onSave,
  onDelete,
  onLeave,
  onSharedChange,
  onBack,
  onOpenList,
  onCreateList,
}: {
  section: string;
  onSection: (section: string) => void;
  sidebarWidth: number;
  workspace: WorkspaceInfo;
  currentUserId?: number;
  lists: TaskList[];
  taskCount: number | null;
  onSave: (workspace: WorkspaceInfo) => Promise<void>;
  onDelete: (confirmationName: string) => Promise<void>;
  onLeave: (userId: number) => Promise<void>;
  onSharedChange: (isShared: boolean) => void;
  onBack: () => void;
  onOpenList: (id: number) => void;
  onCreateList: () => void;
}) {
  const [name, setName] = useState(workspace.name);
  const [description, setDescription] = useState(workspace.description);
  const [color, setColor] = useState(workspace.color);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<
    (() => void) | null
  >(null);
  const canManage = workspace.is_owner !== false;
  const dirty =
    name !== workspace.name ||
    description !== workspace.description ||
    color !== workspace.color;
  const leave = (action: () => void) => {
    if (busy) return;
    if (dirty) setPendingNavigation(() => action);
    else action();
  };
  return (
    <>
      <SettingsLayout
        sidebarWidth={sidebarWidth}
        title="Settings"
        subtitle="Preferences and workspace"
        menus={settingsMenus(workspace.name, canManage)}
        section={section}
        onSection={(next) => {
          if (next.startsWith("workspace-")) onSection(next);
          else leave(() => onSection(next));
        }}
        onBack={() => leave(onBack)}
      >
        {section === "workspace-sharing" && canManage && <ShareWorkspace id={workspace.id} />}
        {section === "workspace-members" && (
          <WorkspaceMembers
            workspace={workspace}
            currentUserId={currentUserId}
            onLeave={onLeave}
            onSharedChange={onSharedChange}
          />
        )}
        {section === "workspace-general" && canManage && (
          <>
            <p className="settings-intro">
              Give this workspace its own name and identity.
            </p>
            <form
              className="settings-card settings-form"
              onChange={() => setSaved(false)}
              onSubmit={async (event) => {
                event.preventDefault();
                if (busy || !name.trim()) return;
                setBusy(true);
                setError("");
                try {
                  await onSave({
                    ...workspace,
                    name: name.trim(),
                    description: description.trim(),
                    color,
                  });
                  setName(name.trim());
                  setDescription(description.trim());
                  setSaved(true);
                } catch (error) {
                  setError(
                    error instanceof Error
                      ? error.message
                      : "Could not save workspace.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                Name
                <input
                  required
                  maxLength={120}
                  value={name}
                  disabled={busy}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label>
                Description
                <textarea
                  maxLength={2000}
                  rows={3}
                  value={description}
                  disabled={busy}
                  placeholder="What is this workspace for?"
                  onChange={(event) => setDescription(event.target.value)}
                />
              </label>
              <fieldset className="workspace-colors" disabled={busy}>
                <legend>Workspace color</legend>
                <div className="workspace-color-options">
                  {listColors.map(([label, value]) => (
                    <button
                      type="button"
                      key={value}
                      aria-label={label}
                      aria-pressed={color === value}
                      style={{ backgroundColor: value }}
                      onClick={() => {
                        setColor(value);
                        setSaved(false);
                      }}
                    />
                  ))}
                </div>
              </fieldset>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
              <div className="settings-form-actions">
                <Button
                  type="submit"
                  busy={busy}
                  disabled={!dirty || !name.trim()}
                >
                  {busy ? "Saving…" : "Save changes"}
                </Button>
                {saved && <span role="status">Changes saved</span>}
              </div>
            </form>
            <section className="settings-card workspace-delete">
              <div>
                <h2>Delete workspace</h2>
                <p>
                  Permanently delete this workspace and all its lists and tasks.
                </p>
              </div>
              <Button
                variant="danger-ghost"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
              >
                Delete workspace
              </Button>
            </section>
          </>
        )}
        {section === "workspace-general" && !canManage && (
          <section className="settings-card">
            <h2>{workspace.name}</h2>
            {workspace.description && <p>{workspace.description}</p>}
            <p>Shared with you</p>
          </section>
        )}
        {section === "workspace-lists" && (
          <>
            <p className="settings-intro">
              Organize the lists that belong to this workspace.
            </p>
            <section className="settings-card">
              {lists.length ? (
                lists.map((list) => (
                  <div key={list.id} className="settings-option">
                    <div className="settings-list-name">
                      <ListIcon icon={list.icon} color={list.color} />
                      <div>
                        <strong>{list.name}</strong>
                        {list.description && <p>{list.description}</p>}
                      </div>
                    </div>
                    <Button
                      size="small"
                      onClick={() => leave(() => onOpenList(list.id))}
                    >
                      Open list
                    </Button>
                  </div>
                ))
              ) : (
                <p>No lists in this workspace yet.</p>
              )}
              <Button onClick={() => leave(onCreateList)}>Create list</Button>
            </section>
          </>
        )}
        {section === "workspace-overview" && (
          <>
            <p className="settings-intro">A quick look at this workspace.</p>
            <section className="settings-card">
              <div className="settings-option">
                <strong>Workspace</strong>
                <span>{workspace.name}</span>
              </div>
              <div className="settings-option">
                <strong>Lists</strong>
                <span>{lists.length}</span>
              </div>
              <div className="settings-option">
                <strong>Tasks</strong>
                <span>{taskCount ?? "—"}</span>
              </div>
            </section>
            <p className="settings-note">
              Tasks belong to lists within this workspace. Your account
              preferences apply across all workspaces.
            </p>
          </>
        )}
      </SettingsLayout>
      {confirmDelete && (
        <ConfirmationModal
          title="Delete workspace?"
          description={
            <>
              “{workspace.name}” and all its lists and tasks will be permanently
              deleted. This can’t be undone.
            </>
          }
          confirmLabel="Delete workspace"
          busyLabel="Deleting…"
          variant="danger"
          confirmationText={workspace.name}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            await onDelete(workspace.name);
            setConfirmDelete(false);
          }}
        />
      )}
      {pendingNavigation && (
        <ConfirmationModal
          title="Discard unsaved changes?"
          description="Your workspace changes have not been saved."
          confirmLabel="Discard"
          listColor={workspace.color}
          initialFocus="confirm"
          onCancel={() => setPendingNavigation(null)}
          onConfirm={() => {
            const action = pendingNavigation;
            setPendingNavigation(null);
            action();
          }}
        />
      )}
    </>
  );
}
