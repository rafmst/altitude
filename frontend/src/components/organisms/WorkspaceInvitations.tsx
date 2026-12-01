import { useEffect, useRef, useState, type CSSProperties } from "react";
import * as api from "../../api";
import type { WorkspaceInvitation } from "../../types";
import { AltitudeLogo } from "../atoms/AltitudeLogo";
import { ArrowRight, Envelope } from "../atoms/AppIcons";
import { Button } from "../atoms/Button";
import { UserAvatar } from "../atoms/UserAvatar";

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
    <main className="workspace-inbox-page">
      <div className="workspace-inbox">
        <nav className="workspace-inbox-nav" aria-label="Invitation navigation">
          <AltitudeLogo size={32} />
          <Button variant="ghost" disabled={busy !== null} onClick={onClose}>
            <ArrowRight size={16} className="workspace-inbox-back-arrow" />
            Back to Altitude
          </Button>
        </nav>
        <header className="workspace-inbox-header">
          <h1 id="workspace-inbox-title" ref={title} tabIndex={-1}>
            Workspace invitations
          </h1>
          <p>
            Accept an invitation to find the shared workspace in your switcher.
          </p>
        </header>

        {invitations === null && !error && (
          <div className="workspace-inbox-state" role="status">
            Loading invitations…
          </div>
        )}
        {invitations?.length === 0 && (
          <div className="workspace-inbox-state" role="status">
            <Envelope size={24} />
            <strong>No pending invitations</strong>
          </div>
        )}
        {invitations !== null && invitations.length > 0 && (
          <ul
            className="workspace-inbox-list"
            aria-labelledby="workspace-inbox-title"
          >
            {invitations.map((invitation) => (
              <li className="workspace-inbox-item" key={invitation.id}>
                <div className="workspace-inbox-identity">
                  <span
                    className="workspace-avatar"
                    aria-hidden="true"
                    style={
                      {
                        "--workspace-color": invitation.workspace_color,
                      } as CSSProperties
                    }
                  >
                    {Array.from(
                      invitation.workspace_name.trim(),
                    )[0]?.toUpperCase() || "?"}
                  </span>
                  <div>
                    <h2>{invitation.workspace_name}</h2>
                    <p className="workspace-inbox-inviter">
                      <UserAvatar
                        name={invitation.inviter_name}
                        avatar={invitation.inviter_avatar}
                      />
                      <span>Invited by {invitation.inviter_name}</span>
                    </p>
                  </div>
                </div>
                <div className="workspace-invitation-actions">
                  <Button
                    variant="ghost"
                    disabled={busy !== null || pendingAcceptance !== null}
                    aria-label={`Ignore invitation to ${invitation.workspace_name}`}
                    onClick={() => void decide(invitation, "ignored")}
                  >
                    Ignore
                  </Button>
                  <Button
                    className="workspace-inbox-accept"
                    busy={busy === invitation.id}
                    disabled={
                      busy !== null ||
                      (pendingAcceptance !== null &&
                        pendingAcceptance !== invitation.id)
                    }
                    aria-label={
                      pendingAcceptance === invitation.id
                        ? `Open workspace ${invitation.workspace_name}`
                        : `Accept invitation to ${invitation.workspace_name}`
                    }
                    onClick={() => void decide(invitation, "accepted")}
                  >
                    {pendingAcceptance === invitation.id
                      ? "Open workspace"
                      : "Accept"}
                    <ArrowRight size={16} />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {error && (
          <div className="workspace-inbox-error">
            <p className="error" role="alert">
              {error}
            </p>
            {invitations === null && (
              <Button onClick={() => setAttempt((value) => value + 1)}>
                Try again
              </Button>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

type SentInvitation = {
  id: number;
  email: string;
  status: "pending" | "accepted" | "inactive";
};

export function ShareWorkspace({ id }: { id: number }) {
  const [invitations, setInvitations] = useState<SentInvitation[] | null>(null);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [resending, setResending] = useState<number | null>(null);
  const [resendResult, setResendResult] = useState<{
    id: number;
    message: string;
    failed: boolean;
  } | null>(null);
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

  async function resend(invitation: SentInvitation) {
    if (resending !== null || busy) return;
    setResending(invitation.id);
    setError("");
    setResendResult(null);
    try {
      await api.request(
        `/workspace-invitations/${invitation.id}/resend`,
        "POST",
      );
      setInvitations(
        (items) =>
          items?.map((item) =>
            item.id === invitation.id ? { ...item, status: "pending" } : item,
          ) ?? null,
      );
      setResendResult({
        id: invitation.id,
        message:
          invitation.status === "inactive"
            ? "Invitation sent"
            : "Invitation resent",
        failed: false,
      });
    } catch (error) {
      setResendResult({
        id: invitation.id,
        message:
          error instanceof Error
            ? error.message
            : "Could not resend the invitation.",
        failed: true,
      });
    } finally {
      setResending(null);
    }
  }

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
          if (busy || resending !== null || invitations === null) return;
          const existing = invitations.find(
            (item) => item.email.toLowerCase() === email.trim().toLowerCase(),
          );
          if (existing) {
            setSent(false);
            setError(
              existing.status === "accepted"
                ? "This account already has access."
                : existing.status === "inactive"
                  ? "Use Invite again next to the inactive invitation below."
                  : "Use Resend next to the pending invitation below.",
            );
            return;
          }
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
            disabled={
              resending !== null || invitations === null || !email.trim()
            }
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
              <div className="workspace-invitation-recipient">
                <strong>{invitation.email}</strong>
                {resendResult?.id === invitation.id && (
                  <p
                    className={resendResult.failed ? "error" : undefined}
                    role={resendResult.failed ? "alert" : "status"}
                  >
                    {resendResult.message}
                  </p>
                )}
              </div>
              <div className="workspace-invitation-status-actions">
                <span>
                  {invitation.status === "pending"
                    ? "Pending"
                    : invitation.status === "inactive"
                      ? "Inactive"
                      : "Accepted"}
                </span>
                {invitation.status !== "accepted" && (
                  <Button
                    size="small"
                    busy={resending === invitation.id}
                    disabled={busy || resending !== null}
                    aria-label={
                      invitation.status === "inactive"
                        ? `Invite again: ${invitation.email}`
                        : `Resend invitation to ${invitation.email}`
                    }
                    onClick={() => void resend(invitation)}
                  >
                    {resending === invitation.id
                      ? "Sending…"
                      : invitation.status === "inactive"
                        ? "Invite again"
                        : "Resend"}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
