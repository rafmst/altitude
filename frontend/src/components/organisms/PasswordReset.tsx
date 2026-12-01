import { useState, type FormEvent } from "react";
import * as api from "../../api";
import { AltitudeLogo } from "../atoms/AltitudeLogo";
import { Button } from "../atoms/Button";
import { PasswordInput } from "../molecules/PasswordInput";

type Step = "email" | "code" | "password";

const titles: Record<Step, string> = {
  email: "Reset your password",
  code: "Enter your reset code",
  password: "Create a new password",
};

const actions: Record<Step, string> = {
  email: "Send reset code",
  code: "Verify code",
  password: "Save new password",
};

export function PasswordReset({
  initialEmail,
  onExit,
}: {
  initialEmail: string;
  onExit: (email: string, completed: boolean) => void;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [step, setStep] = useState<Step>("email");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (step === "email") {
        await api.request("/auth/password-reset/request", "POST", {
          email: email.trim(),
        });
        setStep("code");
      } else if (step === "code") {
        const result = await api.request<{ reset_token: string }>(
          "/auth/password-reset/verify",
          "POST",
          {
            email: email.trim(),
            code: form.get("code"),
          },
        );
        setToken(result.reset_token);
        setStep("password");
      } else {
        const password = form.get("password");
        const confirmation = form.get("confirm_password");
        if (password !== confirmation)
          throw new Error("Passwords do not match.");
        await api.request("/auth/password-reset/complete", "POST", {
          reset_token: token,
          password,
          confirm_password: confirmation,
        });
        onExit(email, true);
      }
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not reset your password. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <form key={step} className="modal auth-card" onSubmit={submit}>
        <div className="auth-brand">
          <AltitudeLogo size={36} />
          <strong>Altitude</strong>
        </div>
        <h1>{titles[step]}</h1>
        {step === "email" && (
          <>
            <p>Enter the email address you use to sign in.</p>
            <label>
              Email
              <input
                type="email"
                autoComplete="email"
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={busy}
                autoFocus
                required
              />
            </label>
          </>
        )}
        {step === "code" && (
          <>
            <p>
              If there’s an account for {email.trim()}, you’ll receive a
              six-digit code. The most recent code expires after 10 minutes.
            </p>
            <label>
              Six-digit code
              <input
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                disabled={busy}
                autoFocus
                required
              />
            </label>
          </>
        )}
        {step === "password" && (
          <>
            <div>
              <label htmlFor="reset-password">New password</label>
              <PasswordInput
                id="reset-password"
                name="password"
                autoComplete="new-password"
                placeholder="At least 12 characters"
                minLength={12}
                maxLength={128}
                disabled={busy}
                autoFocus
                required
              />
            </div>
            <div>
              <label htmlFor="reset-confirm-password">
                Confirm new password
              </label>
              <PasswordInput
                id="reset-confirm-password"
                name="confirm_password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                disabled={busy}
                required
              />
            </div>
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" className="modal-submit" busy={busy}>
          {busy ? "Just a moment…" : actions[step]}
        </Button>
        {step === "code" && (
          <button
            type="button"
            className="auth-switch"
            disabled={busy}
            onClick={() => {
              setError("");
              setStep("email");
            }}
          >
            Request another code
          </button>
        )}
        <button
          type="button"
          className="auth-switch"
          disabled={busy}
          onClick={() => onExit(email, false)}
        >
          Back to sign in
        </button>
      </form>
    </div>
  );
}
