import { useServerConnection } from "../../lib/serverConnection";
import { Button } from "../atoms/Button";
import { useState, type FormEvent } from "react";
import { AltitudeLogo } from "../atoms/AltitudeLogo";
import { ArrowUpRight } from "../atoms/AppIcons";
import { PasswordInput } from "../molecules/PasswordInput";
import { PasswordReset } from "./PasswordReset";
import * as api from "../../api";
export function AuthScreen({
  onAuthenticated,
}: {
  onAuthenticated: () => Promise<void>;
}) {
  const server = useServerConnection();
  const [register, setRegister] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [passwordReset, setPasswordReset] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const password = String(form.get("password"));
      if (register) {
        const confirmation = String(form.get("confirm_password"));
        if (password !== confirmation)
          throw new Error("Passwords do not match.");
        await api.registerAccount(
          String(form.get("name")),
          String(form.get("email")),
          password,
          confirmation,
        );
      } else await api.signIn(String(form.get("email")), password);
      await onAuthenticated();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to sign in. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (resetting)
    return (
      <PasswordReset
        initialEmail={email}
        onExit={(address, completed) => {
          setEmail(address);
          setPasswordReset(completed);
          setResetting(false);
        }}
      />
    );
  return (
    <div className="auth-screen">
      <form className="modal auth-card" onSubmit={submit}>
        <div className="auth-brand">
          <AltitudeLogo size={36} />
          <strong>Altitude</strong>
        </div>
        <h1>{register ? "Create your account" : "Welcome back"}</h1>
        <p>
          {register
            ? "A simple space for your lists and tasks."
            : "Sign in to your lists and tasks."}
        </p>
        {passwordReset && (
          <p role="status">Password updated. Sign in with your new password.</p>
        )}
        {server && (
          <div className="server-connection-summary">
            <span title={server.url}>{server.url.replace(/\/api$/, "")}</span>
            <Button
              variant="ghost"
              size="small"
              disabled={busy}
              onClick={server.changeServer}
            >
              Change server
            </Button>
          </div>
        )}
        {register && (
          <label>
            Name
            <input
              name="name"
              autoComplete="name"
              placeholder="Your name"
              required
              maxLength={120}
              disabled={busy}
            />
          </label>
        )}
        <label>
          Email
          <input
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            autoFocus
            disabled={busy}
          />
        </label>
        <div>
          <label htmlFor="password">Password</label>
          <PasswordInput
            key={register ? "register" : "login"}
            id="password"
            name="password"
            autoComplete={register ? "new-password" : "current-password"}
            minLength={12}
            maxLength={128}
            placeholder="At least 12 characters"
            required
            disabled={busy}
          />
        </div>
        {!register && (
          <button
            type="button"
            className="auth-switch"
            disabled={busy}
            onClick={() => {
              setError("");
              setResetting(true);
            }}
          >
            Forgot password?
          </button>
        )}
        {register && (
          <div>
            <label htmlFor="confirm-password">Confirm password</label>
            <PasswordInput
              id="confirm-password"
              name="confirm_password"
              autoComplete="new-password"
              placeholder="Re-enter your password"
              minLength={12}
              maxLength={128}
              required
              disabled={busy}
            />
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button
          variant="default"
          type="submit"
          className="modal-submit"
          disabled={busy}
        >
          {busy ? "Just a moment…" : register ? "Create account" : "Sign in"}
          <ArrowUpRight size={15} />
        </Button>
        <button
          type="button"
          className="auth-switch"
          disabled={busy}
          onClick={() => {
            setRegister(!register);
            setPasswordReset(false);
            setError("");
          }}
        >
          {register
            ? "Already have an account? Sign in"
            : "New here? Create an account"}
        </button>
      </form>
    </div>
  );
}
