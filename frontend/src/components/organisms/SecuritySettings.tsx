import { useRef, useState } from "react";
import { Button } from "../atoms/Button";
import { PasswordInput } from "../molecules/PasswordInput";
import * as api from "../../api";

export function SecuritySettings() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState<"password" | null>(null);
  const [passwordError, setPasswordError] = useState("");
  const [passwordSaved, setPasswordSaved] = useState(false);
  const pending = useRef(false);
  return (
    <>
      <p className="settings-intro">
        Manage the security of your account across all workspaces.
      </p>
      <form
        className="settings-card settings-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (pending.current || busy) return;
          setPasswordSaved(false);
          setPasswordError("");
          if (password !== confirmation) {
            setPasswordError("Passwords do not match.");
            return;
          }
          pending.current = true;
          setBusy("password");
          try {
            await api.request("/account/password", "POST", {
              current_password: currentPassword,
              password,
              confirm_password: confirmation,
            });
            setCurrentPassword("");
            setPassword("");
            setConfirmation("");
            setPasswordSaved(true);
          } catch (error) {
            setPasswordError(
              error instanceof Error
                ? error.message
                : "Could not change password.",
            );
          } finally {
            pending.current = false;
            setBusy(null);
          }
        }}
      >
        <h2>Password</h2>
        <p className="settings-note">
          Use 12–128 characters. Changing your password signs out your other
          sessions.
        </p>
        <label>
          Current password
          <PasswordInput
            name="current_password"
            autoComplete="current-password"
            required
            maxLength={128}
            value={currentPassword}
            disabled={!!busy}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
        </label>
        <label>
          New password
          <PasswordInput
            name="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
            value={password}
            disabled={!!busy}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <label>
          Confirm new password
          <PasswordInput
            name="confirm_password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
            value={confirmation}
            disabled={!!busy}
            onChange={(event) => setConfirmation(event.target.value)}
          />
        </label>
        {passwordError && (
          <p className="error" role="alert">
            {passwordError}
          </p>
        )}
        <div className="settings-form-actions">
          <Button
            type="submit"
            disabled={!!busy || !currentPassword || !password || !confirmation}
            busy={busy === "password"}
          >
            {busy === "password" ? "Updating…" : "Change password"}
          </Button>
          {passwordSaved && <span role="status">Password updated</span>}
        </div>
      </form>
    </>
  );
}
