import { Check, ArrowRight } from "./AppIcons";
import type { Status } from "../../types";
export function StatusIcon({
  status,
  onClick,
  completing = false,
  disabled = false,
}: {
  status: Status;
  onClick?: () => void;
  completing?: boolean;
  disabled?: boolean;
}) {
  const className =
    "status-icon " +
    status.toLowerCase().replaceAll(" ", "-") +
    (completing ? " completion-splash" : "");
  const content =
    status === "Done" ? (
      <Check size={13} />
    ) : status === "In progress" ? (
      <ArrowRight size={13} />
    ) : null;
  return onClick ? (
    <button
      type="button"
      className={className}
      onClick={onClick}
      disabled={disabled}
      aria-busy={disabled}
      aria-label={
        completing
          ? "Completing task"
          : status === "Done"
            ? "Mark as backlog"
            : "Mark complete"
      }
      title={status}
    >
      {content}
    </button>
  ) : (
    <span className={className} title={status} aria-label={status}>
      {content}
    </span>
  );
}
