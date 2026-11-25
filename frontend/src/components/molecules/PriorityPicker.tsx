import { useState } from "react";
import { PopupMenu } from "./PopupMenu";
import { Flag } from "../atoms/AppIcons";
import type { Priority } from "../../types";
const priorities: Priority[] = ["None", "Low", "Medium", "High"];
export function PriorityPicker({
  priority,
  iconOnly = false,
  label,
  onChange,
  onError,
}: {
  priority: Priority;
  iconOnly?: boolean;
  label: string;
  onChange: (priority: Priority) => Promise<void>;
  onError: (error: unknown) => void;
}) {
  const [busy, setBusy] = useState(false);
  async function change(next: Priority) {
    if (next === priority || busy) return;
    setBusy(true);
    try {
      await onChange(next);
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <PopupMenu
      label={iconOnly ? `${label}: ${priority}` : label}
      align="start"
      className={"priority priority-picker " + priority.toLowerCase()}
      disabled={busy}
      trigger={
        <>
          <Flag size={12} />
          {!iconOnly && (priority === "None" ? "—" : priority)}
        </>
      }
      items={priorities.map((value) => ({
        id: value,
        label: value,
        content: (
          <span className={"priority " + value.toLowerCase()}>
            <Flag size={14} />
            {value}
          </span>
        ),
        checked: value === priority,
        onSelect: () => {
          void change(value);
        },
      }))}
    />
  );
}
