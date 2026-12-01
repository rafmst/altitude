import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Button, type ButtonProps } from "../atoms/Button";

/** Mount to open. Native dialog contains focus and makes the page behind it inert. */
export function ConfirmationModal({
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  busyLabel = "Saving…",
  variant = "branded",
  listColor,
  initialFocus = "cancel",
  confirmationText,
  onConfirm,
  onCancel,
}: {
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string | null;
  busyLabel?: string;
  variant?: ButtonProps["variant"];
  listColor?: string;
  initialFocus?: "cancel" | "confirm";
  confirmationText?: string;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const confirmationInput = useRef<HTMLInputElement>(null);
  const [typedConfirmation, setTypedConfirmation] = useState("");
  const confirmed =
    confirmationText === undefined || typedConfirmation === confirmationText;
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const titleId = useId();
  const descriptionId = useId();
  useLayoutEffect(() => {
    const previous = document.activeElement;
    const panel = dialog.current;
    panel?.showModal();
    if (confirmationText !== undefined) confirmationInput.current?.focus();
    else (initialFocus === "confirm" ? confirm : cancel).current?.focus();
    return () => {
      panel?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, [initialFocus, confirmationText]);
  async function submit() {
    if (pending.current || !confirmed) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await onConfirm();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Something went wrong.",
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return createPortal(
    <dialog
      ref={dialog}
      className="modal confirmation-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      aria-busy={busy}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!pending.current) onCancel();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <h2 id={titleId}>{title}</h2>
      <p id={descriptionId}>{description}</p>
      {confirmationText !== undefined && (
        <label className="confirmation-name">
          <span>
            Type <strong>{confirmationText}</strong> to confirm.
          </span>
          <input
            ref={confirmationInput}
            value={typedConfirmation}
            disabled={busy}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(event) => {
              setTypedConfirmation(event.target.value);
              setError("");
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void submit();
              }
            }}
          />
        </label>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="confirmation-actions">
        {cancelLabel !== null && (
          <Button ref={cancel} disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </Button>
        )}
        <Button
          ref={confirm}
          variant={variant}
          listColor={listColor}
          busy={busy}
          disabled={!confirmed}
          onClick={() => void submit()}
        >
          {busy ? busyLabel : confirmLabel}
        </Button>
      </div>
    </dialog>,
    document.body,
  );
}
