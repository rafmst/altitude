import { Check, ArrowRight } from "./AppIcons";
import type { Status } from "../../types";
export function StatusIcon({
  status,
  onClick,
  disabled = false,
}: {
  status: Status;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const className = "status-icon " + status.toLowerCase().replaceAll(" ", "-");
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
      aria-label={status === "Done" ? "Mark as backlog" : "Mark complete"}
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
