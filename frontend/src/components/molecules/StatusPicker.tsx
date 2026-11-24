import { useState } from "react";
import { PopupMenu } from "./PopupMenu";

import { statuses, type Status } from "../../types";
export function StatusPicker({
  status,
  label,
  onChange,
  onError,
}: {
  status: Status;
  label: string;
  onChange: (status: Status) => Promise<void>;
  onError: (error: unknown) => void;
}) {
  const [busy, setBusy] = useState(false);
  async function change(next: Status) {
    if (next === status || busy) return;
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
      label={label}
      className={
        "status-label status-picker " +
        status.toLowerCase().replaceAll(" ", "-")
      }
      disabled={busy}
      align="start"
      trigger={status}
      items={statuses.map((value) => ({
        id: value,
        label: value,
        content: (
          <span
            className={
              "status-label " + value.toLowerCase().replaceAll(" ", "-")
            }
          >
            {value}
          </span>
        ),
        checked: value === status,
        onSelect: () => {
          void change(value);
        },
      }))}
    />
  );
}
