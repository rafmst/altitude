import { useEffect, useRef, useState } from "react";
import * as api from "../../api";
import type { WorkspaceInvitation } from "../../types";
import { Button } from "../atoms/Button";

type Decision = "accepted" | "ignored";

export function WorkspaceInvitations({
  onClose,
  onAccepted,
  onLoaded,
}: {
  onClose: () => void;
  onAccepted: (workspaceId: number) => Promise<void>;
  onLoaded: (invitations: WorkspaceInvitation[]) => void;
}) {
  const [invitations, setInvitations] = useState<WorkspaceInvitation[] | null>(
    null,
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pendingAcceptance, setPendingAcceptance] = useState<number | null>(
    null,
  );
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => title.current?.focus(), []);
  useEffect(() => {
    let active = true;
    setError("");
    api.request<WorkspaceInvitation[]>("/workspace-invitations").then(
      (items) => {
        if (!active) return;
        setInvitations(items);
        onLoaded(items);
      },
      (error: Error) => {
        if (active) setError(error.message);
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, onLoaded]);

  async function decide(invitation: WorkspaceInvitation, status: Decision) {
    if (busy !== null || invitations === null) return;
    setBusy(invitation.id);
    setError("");
    try {
      const { workspace_id } = await api.request<{ workspace_id: number }>(
        `/workspace-invitations/${invitation.id}`,
        "PATCH",
        { status },
      );
      if (status === "accepted") {
        setPendingAcceptance(invitation.id);
        await onAccepted(workspace_id);
        setPendingAcceptance(null);
      }
      const remaining = invitations.filter((item) => item.id !== invitation.id);
      setInvitations(remaining);
      onLoaded(remaining);
      title.current?.focus();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not update the invitation.",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="auth-screen">
      <section
        className="modal auth-card workspace-inbox"
        aria-labelledby="workspace-inbox-title"
      >
        <h1 id="workspace-inbox-title" ref={title} tabIndex={-1}>
          Workspace invitations
        </h1>
        {invitations === null && !error && (
          <p role="status">Loading invitations…</p>
        )}
        {invitations?.length === 0 && <p>No pending invitations.</p>}
        {invitations?.map((invitation) => (
          <div className="settings-option" key={invitation.id}>
            <div>
              <strong>{invitation.workspace_name}</strong>
              <p>Invited by {invitation.inviter_name}</p>
            </div>
            <div className="workspace-invitation-actions">
              <Button
                size="small"
                busy={busy === invitation.id}
                disabled={
                  busy !== null ||
                  (pendingAcceptance !== null &&
                    pendingAcceptance !== invitation.id)
                }
                onClick={() => void decide(invitation, "accepted")}
              >
                {pendingAcceptance === invitation.id
                  ? "Open workspace"
                  : "Accept"}
              </Button>
              <Button
                size="small"
                variant="ghost"
                disabled={busy !== null || pendingAcceptance !== null}
                onClick={() => void decide(invitation, "ignored")}
              >
                Ignore
              </Button>
            </div>
          </div>
        ))}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="workspace-invitation-actions">
          {invitations === null && error && (
            <Button onClick={() => setAttempt((value) => value + 1)}>
              Try again
            </Button>
          )}
          <Button variant="ghost" disabled={busy !== null} onClick={onClose}>
            Done
          </Button>
        </div>
      </section>
    </main>
  );
}

type SentInvitation = {
  id: number;
  email: string;
  status: "pending" | "accepted";
};

export function ShareWorkspace({ id }: { id: number }) {
  const [invitations, setInvitations] = useState<SentInvitation[] | null>(null);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const path = `/workspaces/${id}/invitations`;

  useEffect(() => {
    let active = true;
    setError("");
    api.request<SentInvitation[]>(path).then(
      (items) => {
        if (active) setInvitations(items);
      },
      (error: Error) => {
        if (active) setError(error.message);
      },
    );
    return () => {
      active = false;
    };
  }, [path, attempt]);

  return (
    <>
      <p className="settings-intro">
        Invite someone with an Altitude account. After they accept, they can
        view and edit this workspace’s lists and tasks.
      </p>
      <form
        className="settings-card settings-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy || invitations === null) return;
          setBusy(true);
          setError("");
          setSent(false);
          try {
            const invitation = await api.request<SentInvitation>(path, "POST", {
              email: email.trim(),
            });
            setInvitations((items) => [...(items ?? []), invitation]);
            setEmail("");
            setSent(true);
          } catch (error) {
            setError(
              error instanceof Error
                ? error.message
                : "Could not send the invitation.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Account email address
          <input
            type="email"
            required
            maxLength={254}
            value={email}
            disabled={busy}
            onChange={(event) => {
              setEmail(event.target.value);
              setSent(false);
            }}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="settings-form-actions">
          <Button
            type="submit"
            busy={busy}
            disabled={invitations === null || !email.trim()}
          >
            Send invitation
          </Button>
          {invitations === null && error && (
            <Button
              type="button"
              onClick={() => setAttempt((value) => value + 1)}
            >
              Try again
            </Button>
          )}
          {sent && <span role="status">Invitation sent</span>}
        </div>
      </form>
      {invitations === null && !error && (
        <p role="status">Loading invitations…</p>
      )}
      {invitations !== null && invitations.length > 0 && (
        <section className="settings-card" aria-label="Workspace access">
          {invitations.map((invitation) => (
            <div
              className="settings-option workspace-invitation-status"
              key={invitation.id}
            >
              <strong>{invitation.email}</strong>
              <span>
                {invitation.status === "pending" ? "Pending" : "Accepted"}
              </span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
