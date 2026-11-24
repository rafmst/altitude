import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useRef, useState, type FormEvent } from "react";
import App from "../../App";
import * as api from "../../api";
import { detectPlatform } from "../../lib/platform";
import { ServerConnectionContext } from "../../lib/serverConnection";
import { Button } from "../atoms/Button";
import { AltitudeLogo } from "../atoms/AltitudeLogo";

export function DesktopConnection() {
  const platform = detectPlatform(navigator);
  const desktop = isTauri() && platform !== "android" && platform !== "ios";
  const [loading, setLoading] = useState(desktop);
  const [editing, setEditing] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    if (!desktop) return;
    let active = true;
    api
      .getDesktopServer()
      .then((saved) => {
        if (!active) return;
        setUrl(saved);
        setInput(saved || "");
      })
      .catch(() => {
        if (active)
          setError(
            "Could not read your saved server. Enter its address to continue.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [desktop]);

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const saved = await api.connectDesktopServer(input);
      setUrl(saved);
      setInput(saved);
      setEditing(false);
      setGeneration((current) => current + 1);
    } catch (cause) {
      setError(
        typeof cause === "string"
          ? cause
          : cause instanceof Error
            ? cause.message
            : "Could not connect to this server.",
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  if (!desktop) return <App />;
  if (loading)
    return (
      <div className="loading">
        <AltitudeLogo /> Opening Altitude…
      </div>
    );
  if (!url || editing)
    return (
      <div className="auth-screen">
        <form className="modal auth-card server-card" onSubmit={connect}>
          <div className="auth-brand">
            <AltitudeLogo size={36} />
            <strong>Altitude</strong>
          </div>
          <h1>Connect to your server</h1>
          <p>Choose where your lists and tasks are hosted.</p>
          <label htmlFor="server-url">Server URL</label>
          <input
            id="server-url"
            name="server_url"
            type="url"
            autoFocus
            required
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="http://your-server:8788"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            disabled={busy}
            aria-describedby="server-url-help"
          />
          <p id="server-url-help" className="server-help">
            Include HTTP or HTTPS and the app’s port. HTTP works with private
            LAN or Tailscale servers. Your choice is saved on this device.
          </p>
          {url && (
            <p className="server-help">
              Connecting signs you out of the previous server on this device.
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <Button
            type="submit"
            variant="default"
            className="modal-submit"
            busy={busy}
          >
            {busy ? "Connecting…" : "Connect"}
          </Button>
          {url && (
            <Button
              variant="ghost"
              className="server-cancel"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setInput(url);
                setError("");
              }}
            >
              Cancel
            </Button>
          )}
        </form>
      </div>
    );
  return (
    <ServerConnectionContext.Provider
      value={{
        url,
        changeServer: () => {
          api.resetConnection();
          setInput(url);
          setError("");
          setEditing(true);
        },
      }}
    >
      <App key={generation} />
    </ServerConnectionContext.Provider>
  );
}
