import { Button } from "../atoms/Button";
import { useState, useLayoutEffect, useRef, type FormEvent } from "react";
import { AltitudeLogo } from "../atoms/AltitudeLogo";
import { ArrowUpRight } from "../atoms/AppIcons";
import { prepareWelcomeSound } from "../../lib/welcomeSound";
import { listColors } from "../../constants/listAppearance";
import type { CSSProperties } from "react";
import type { WorkspaceInfo } from "../../types";
import * as api from "../../api";
export function WorkspaceSetup({
  name,
  onCreated,
  initial,
  onCancel,
  onInvitations,
}: {
  name: string;
  onCreated: (sound: boolean, id: number) => Promise<void>;
  initial?: WorkspaceInfo;
  onCancel?: () => void;
  onInvitations?: () => void;
}) {
  const identityFields = useRef<HTMLDivElement>(null);
  const [avatarSize, setAvatarSize] = useState(74);
  useLayoutEffect(() => {
    const fields = identityFields.current;
    if (!fields) return;
    const resize = () => setAvatarSize(fields.getBoundingClientRect().height);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(fields);
    return () => observer.disconnect();
  }, []);
  const [workspaceName, setWorkspaceName] = useState(initial?.name || "");
  const [color, setColor] = useState<string>(initial?.color || "#9271df");
  const [description, setDescription] = useState(initial?.description || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<number | null>(null);
  const [sound, setSound] = useState(true);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (sound && !initial) prepareWelcomeSound();
    setBusy(true);
    setError("");
    try {
      let id = created;
      if (!id) {
        const saved = await api.request<WorkspaceInfo>(
          initial ? `/workspaces/${initial.id}` : "/workspaces",
          initial ? "PATCH" : "POST",
          {
            name: workspaceName.trim(),
            description: description.trim(),
            color,
          },
        );
        id = saved.id;
        setCreated(id);
      }
      await onCreated(sound && !initial, id);
    } catch (error) {
      setError((error as Error).message);
      setBusy(false);
    }
  }
  return (
    <div className="auth-screen">
      <form className="modal auth-card setup-card" onSubmit={submit}>
        <div className="auth-brand">
          <AltitudeLogo size={32} />
          <strong>Altitude</strong>
        </div>
        <div className="onboarding-step">YOUR SPACE, YOUR PACE</div>
        <h1>
          {initial
            ? "Edit workspace"
            : onCancel
              ? "Create a workspace"
              : `Make yourself at home${name ? ", " + name.split(" ")[0] : ""}.`}
        </h1>
        <p>
          Give your workspace a name. There’s room for everything you want to
          do.
        </p>
        <div className="workspace-identity">
          <span
            className="workspace-avatar setup-avatar"
            aria-label="Workspace avatar"
            style={
              {
                "--workspace-color": color,
                width: avatarSize,
                height: avatarSize,
              } as CSSProperties
            }
          >
            {workspaceName.trim().charAt(0).toUpperCase() || "?"}
          </span>
          <div className="workspace-identity-fields" ref={identityFields}>
            <div>
              <input
                name="workspace_name"
                aria-label="Workspace name"
                autoFocus
                required
                maxLength={120}
                placeholder="e.g. My corner of the world"
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                disabled={busy}
              />
            </div>
            <fieldset
              className="workspace-colors"
              aria-label="Workspace color"
              disabled={busy || !!created}
            >
              <div className="workspace-color-options">
                {listColors.map(([label, value]) => (
                  <button
                    key={value}
                    type="button"
                    aria-label={label}
                    aria-pressed={color === value}
                    style={{ backgroundColor: value }}
                    onClick={() => setColor(value)}
                  />
                ))}
              </div>
            </fieldset>
          </div>
        </div>
        <label>
          <span className="workspace-description-label">
            Description <span className="optional">Optional</span>
          </span>
          <textarea
            name="workspace_description"
            maxLength={2000}
            placeholder="What will you make happen here?"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={busy}
          />
        </label>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button
          variant="default"
          type="submit"
          className="modal-submit"
          disabled={busy || !workspaceName.trim()}
        >
          {busy
            ? "Saving workspace…"
            : initial
              ? "Save changes"
              : "Create workspace"}
          <ArrowUpRight size={16} />
        </Button>
        {!initial && (
          <label className="sound-preference">
            <input
              type="checkbox"
              checked={sound}
              disabled={busy}
              onChange={(e) => setSound(e.target.checked)}
            />
            Play a little welcome sound
          </label>
        )}
        {onInvitations && (
          <button type="button" className="auth-switch" disabled={busy} onClick={onInvitations}>
            Workspace invitations
          </button>
        )}
        {onCancel && (
          <button
            type="button"
            className="auth-switch"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
        )}
      </form>
    </div>
  );
}
