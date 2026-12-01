import { useEffect, useId, useState } from "react";
import * as api from "../../api";
import type { WorkspaceInfo } from "../../types";
import { Button } from "../atoms/Button";
import { UserAvatar } from "../atoms/UserAvatar";
import { ConfirmationModal } from "../molecules/ConfirmationModal";

type WorkspaceMember = {
  id: number;
  name: string;
  avatar: string | null;
};

export function WorkspaceMembers({
  workspace,
  currentUserId,
  onLeave,
  onSharedChange,
}: {
  workspace: WorkspaceInfo;
  currentUserId?: number;
  onLeave: (userId: number) => Promise<void>;
  onSharedChange: (isShared: boolean) => void;
}) {
  const { id, name } = workspace;
  const [members, setMembers] = useState<WorkspaceMember[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [target, setTarget] = useState<WorkspaceMember | null>(null);
  const leaveNote = useId();

  useEffect(() => {
    let active = true;
    setError("");
    api.request<WorkspaceMember[]>(`/workspaces/${id}/members`).then(
      (people) => {
        if (active) setMembers(people);
      },
      (reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : "Could not load members.",
          );
      },
    );
    return () => {
      active = false;
    };
  }, [id, attempt]);

  if (error) {
    return (
      <section className="settings-card workspace-members-card">
        <p className="error" role="alert">
          {error}
        </p>
        <Button onClick={() => setAttempt((value) => value + 1)}>
          Try again
        </Button>
      </section>
    );
  }
  if (members === null)
    return (
      <p className="settings-intro" role="status">
        Loading members…
      </p>
    );

  const canLeave = members.length > 1;
  const leaving = target?.id === currentUserId;

  return (
    <section className="settings-card workspace-members-card">
      <ul
        className="workspace-members-list"
        aria-label="People with workspace access"
      >
        {members.map((member) => {
          const isSelf = member.id === currentUserId;
          return (
            <li className="settings-option" key={member.id}>
              <div className="workspace-member-identity">
                <UserAvatar name={member.name} avatar={member.avatar} />
                <strong>
                  {member.name || "Unnamed member"}
                  {isSelf && (
                    <span className="workspace-member-self"> (You)</span>
                  )}
                </strong>
              </div>
              <div className="workspace-member-actions">
                {isSelf ? (
                  <Button
                    size="small"
                    disabled={!canLeave}
                    aria-describedby={!canLeave ? leaveNote : undefined}
                    onClick={() => setTarget(member)}
                  >
                    Leave
                  </Button>
                ) : (
                  <Button
                    size="small"
                    variant="danger-ghost"
                    aria-label={`Remove ${member.name || "member"}`}
                    onClick={() => setTarget(member)}
                  >
                    Remove
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {!canLeave && (
        <p id={leaveNote} className="workspace-leave-note">
          You can leave once another person joins the workspace.
        </p>
      )}
      {target && (
        <ConfirmationModal
          title={leaving ? "Leave workspace?" : "Remove member?"}
          description={
            leaving
              ? `You’ll lose access to ${name} and its lists and tasks.`
              : `${target.name || "This member"} will lose access to ${name} and its lists and tasks.`
          }
          confirmLabel={leaving ? "Leave" : "Remove"}
          busyLabel={leaving ? "Leaving…" : "Removing…"}
          variant="danger"
          onCancel={() => setTarget(null)}
          onConfirm={async () => {
            if (leaving) {
              await onLeave(target.id);
              return;
            }
            const remaining = await api.request<WorkspaceMember[]>(
              `/workspaces/${id}/members/${target.id}`,
              "DELETE",
            );
            setMembers(remaining);
            onSharedChange(remaining.length > 1);
            setTarget(null);
          }}
        />
      )}
    </section>
  );
}
