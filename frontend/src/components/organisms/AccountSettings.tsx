import { useRef, useState } from "react";
import { Button } from "../atoms/Button";
import { UserAvatar } from "../atoms/UserAvatar";
import { prepareAvatar } from "../../lib/avatar";
import type { UserProfile } from "../../types";
import * as api from "../../api";

export function AccountSettings({
  user,
  onSaved,
  onSignOut,
}: {
  user: UserProfile;
  onSaved: (profile: UserProfile) => void;
  onSignOut: () => Promise<void>;
}) {
  const [name, setName] = useState(user.name);
  const [avatar, setAvatar] = useState(user.avatar ?? null);
  const [busy, setBusy] = useState<"profile" | "avatar" | "signout" | null>(
    null,
  );
  const [profileError, setProfileError] = useState("");
  const [profileSaved, setProfileSaved] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const dirty = name !== user.name || avatar !== (user.avatar ?? null);
  return (
    <>
      <p className="settings-intro">
        Your profile is shared across all your workspaces.
      </p>
      <form
        className="settings-card settings-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (pending.current || busy) return;
          pending.current = true;
          setBusy("profile");
          setProfileError("");
          setProfileSaved(false);
          try {
            const saved = await api.request<UserProfile>("/account", "PATCH", {
              name: name.trim(),
              avatar,
            });
            onSaved(saved);
            setName(saved.name);
            setAvatar(saved.avatar ?? null);
            setProfileSaved(true);
          } catch (error) {
            setProfileError(
              error instanceof Error
                ? error.message
                : "Could not save profile.",
            );
          } finally {
            pending.current = false;
            setBusy(null);
          }
        }}
      >
        <h2>Profile</h2>
        <div className="settings-avatar-editor">
          <UserAvatar email={user.email} name={name} avatar={avatar} />
          <div>
            <Button
              disabled={!!busy}
              onClick={() => fileInput.current?.click()}
            >
              {busy === "avatar" ? "Preparing…" : "Upload avatar"}
            </Button>
            {avatar && (
              <Button
                variant="danger-ghost"
                disabled={!!busy}
                onClick={() => {
                  setAvatar(null);
                  setProfileSaved(false);
                }}
              >
                Remove
              </Button>
            )}
            <p>PNG, JPEG or WebP, up to 5 MB. Cropped to a square.</p>
          </div>
        </div>
        <input
          ref={fileInput}
          className="avatar-file-input"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label="Choose avatar image"
          disabled={!!busy}
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file || pending.current || busy) return;
            pending.current = true;
            setBusy("avatar");
            setProfileError("");
            try {
              setAvatar(await prepareAvatar(file));
              setProfileSaved(false);
            } catch (error) {
              setProfileError(
                error instanceof Error
                  ? error.message
                  : "Could not read this image.",
              );
            } finally {
              pending.current = false;
              setBusy(null);
            }
          }}
        />
        <label>
          Name
          <input
            autoComplete="name"
            required
            maxLength={120}
            value={name}
            disabled={!!busy}
            onChange={(event) => {
              setName(event.target.value);
              setProfileSaved(false);
            }}
          />
        </label>
        <label>
          Email
          <input type="email" value={user.email} readOnly />
          <span className="settings-note">Your email is used to sign in.</span>
        </label>
        {profileError && (
          <p className="error" role="alert">
            {profileError}
          </p>
        )}
        <div className="settings-form-actions">
          <Button
            type="submit"
            disabled={!!busy || !dirty || !name.trim()}
            busy={busy === "profile"}
          >
            {busy === "profile" ? "Saving…" : "Save profile"}
          </Button>
          {profileSaved && <span role="status">Profile saved</span>}
        </div>
      </form>
      <section className="settings-card">
        <div className="settings-option">
          <div>
            <strong>Sign out</strong>
            <p>End your session on this device.</p>
          </div>
          <Button
            variant="danger-ghost"
            disabled={!!busy}
            onClick={async () => {
              if (pending.current || busy) return;
              pending.current = true;
              setBusy("signout");
              try {
                await onSignOut();
              } catch (error) {
                setProfileError(
                  error instanceof Error
                    ? error.message
                    : "Could not sign out.",
                );
              } finally {
                pending.current = false;
                setBusy(null);
              }
            }}
          >
            Sign out
          </Button>
        </div>
      </section>
    </>
  );
}
