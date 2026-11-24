import { PopupMenu } from "../molecules/PopupMenu";
import { ConfirmationModal } from "../molecules/ConfirmationModal";
import { useTaskAutosave } from "../../hooks/useTaskAutosave";
import { StatusPicker } from "../molecules/StatusPicker";
import { PriorityPicker } from "../molecules/PriorityPicker";
import { DueDatePicker } from "../molecules/DueDatePicker";
import { Button } from "../atoms/Button";
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  X,
  Trash2,
  Copy,
  MoreHorizontal,
  AlignLeft,
  Calendar,
  Flag,
  CircleDot,
} from "../atoms/AppIcons";
import type { Task } from "../../types";
const MarkdownEditor = lazy(async () => {
  const { MarkdownEditor } = await import("../molecules/MarkdownEditor");
  return { default: MarkdownEditor };
});

export function TaskDetail({
  task,
  taskId,
  listColor,
  save,
  remove,
  duplicate,
  close: onClose,
}: {
  task: Task;
  taskId?: string;
  listColor?: string;
  save: (t: Task) => Promise<void>;
  remove: () => Promise<void>;
  duplicate: (task: Task) => Promise<void>;
  close: () => void;
}) {
  const [closing, setClosing] = useState(false);
  const exitDuration = 140;
  const motionStyle: CSSProperties & { "--detail-duration": string } = {
    "--detail-duration": `${closing ? exitDuration : 180}ms`,
  };
  const autosave = useTaskAutosave(task, save);
  const { draft } = autosave;
  const [description, setDescription] = useState(task.description);
  const [descriptionSaving, setDescriptionSaving] = useState(false);
  const descriptionSavePending = useRef(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const descriptionDirty = description !== draft.description;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const closingPending = useRef(false);
  function finishClose() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      onClose();
    else setClosing(true);
  }
  async function performClose() {
    if (closingPending.current || busy || descriptionSavePending.current)
      return;
    closingPending.current = true;
    try {
      if (await autosave.flush()) finishClose();
    } finally {
      closingPending.current = false;
    }
  }
  async function close() {
    if (busy || descriptionSavePending.current) return;
    if (descriptionDirty) {
      setConfirmDiscard(true);
      return;
    }
    await performClose();
  }
  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(onClose, exitDuration);
    return () => clearTimeout(timer);
  }, [closing, onClose]);
  return (
    <div
      className={"detail-backdrop" + (closing ? " detail-closing" : "")}
      style={motionStyle}
      onClick={close}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <aside
        className="detail"
        role="dialog"
        aria-modal="true"
        aria-label="Task details"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="detail-top">
          <span>
            Task details{" "}
            <span className="muted">/ {taskId ?? String(task.id)}</span>
          </span>
          <div className="detail-header-actions">
            <PopupMenu
              label="Task actions"
              className="icon-button"
              disabled={busy || descriptionSaving || closing}
              trigger={<MoreHorizontal size={18} />}
              items={[
                {
                  id: "duplicate",
                  label: "Duplicate task",
                  icon: <Copy size={16} />,
                  onSelect: () => {
                    void (async () => {
                      if (busy) return;
                      setBusy(true);
                      setError("");
                      try {
                        if (await autosave.flush()) await duplicate(draft);
                      } catch (error) {
                        setError(
                          error instanceof Error
                            ? error.message
                            : "Could not duplicate task.",
                        );
                      } finally {
                        setBusy(false);
                      }
                    })();
                  },
                },
                {
                  id: "delete",
                  label: "Delete task",
                  icon: <Trash2 size={16} />,
                  danger: true,
                  onSelect: () => setConfirmDelete(true),
                },
              ]}
            />
            <button
              type="button"
              className="icon-button"
              aria-label="Close task"
              disabled={busy || descriptionSaving || closing}
              onClick={close}
            >
              <X size={18} />
            </button>
          </div>
        </div>
        <div className="detail-body">
          <input
            className="detail-title"
            aria-label="Task title"
            maxLength={240}
            autoFocus
            disabled={busy || descriptionSaving || closing}
            value={draft.title}
            onChange={(e) => autosave.update({ title: e.target.value })}
            onBlur={() => {
              void autosave.flush();
            }}
          />
          <fieldset
            className="task-properties"
            disabled={busy || descriptionSaving || closing}
            aria-label="Task properties"
          >
            <div className="property">
              <span>
                <CircleDot size={15} /> Status
              </span>
              <StatusPicker
                status={draft.status}
                label="Task status"
                onChange={async (status) => {
                  autosave.update({ status });
                  await autosave.flush();
                }}
                onError={(error) =>
                  setError(
                    error instanceof Error
                      ? error.message
                      : "Could not change status.",
                  )
                }
              />
            </div>
            <div className="property">
              <span>
                <Flag size={15} /> Priority
              </span>
              <PriorityPicker
                priority={draft.priority}
                label="Task priority"
                onChange={async (priority) => {
                  autosave.update({ priority });
                  await autosave.flush();
                }}
                onError={(error) =>
                  setError(
                    error instanceof Error
                      ? error.message
                      : "Could not change priority.",
                  )
                }
              />
            </div>
            <div className="property">
              <span>
                <Calendar size={15} /> Due date
              </span>
              <DueDatePicker
                value={draft.due_date}
                label="Task due date"
                onChange={async (due_date) => {
                  autosave.update({ due_date });
                  await autosave.flush();
                }}
                onError={(error) =>
                  setError(
                    error instanceof Error
                      ? error.message
                      : "Could not change due date.",
                  )
                }
              />
            </div>
          </fieldset>
          <section className="description-label" aria-label="Description">
            <div className="description-heading">
              <AlignLeft size={15} /> Description
            </div>
            <Suspense
              fallback={
                <p className="description-loading">Loading description…</p>
              }
            >
              <MarkdownEditor
                value={description}
                listColor={listColor}
                disabled={busy || closing}
                dirty={descriptionDirty}
                saving={descriptionSaving}
                onChange={setDescription}
                onSave={async () => {
                  if (
                    descriptionSavePending.current ||
                    busy ||
                    !descriptionDirty
                  )
                    return;
                  descriptionSavePending.current = true;
                  setDescriptionSaving(true);
                  try {
                    await autosave.commitDescription(description);
                  } finally {
                    descriptionSavePending.current = false;
                    setDescriptionSaving(false);
                  }
                }}
              />
            </Suspense>
          </section>
          {autosave.error && (
            <p role="alert" className="error">
              {autosave.error}
              <Button
                size="small"
                onClick={() => {
                  void autosave.flush();
                }}
              >
                Retry
              </Button>
            </p>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </div>
        {confirmDiscard && (
          <ConfirmationModal
            title="Discard unsaved changes?"
            description="Your description changes have not been saved."
            confirmLabel="Discard"
            listColor={listColor}
            initialFocus="confirm"
            onCancel={() => setConfirmDiscard(false)}
            onConfirm={async () => {
              setConfirmDiscard(false);
              setDescription(draft.description);
              await performClose();
            }}
          />
        )}
        {confirmDelete && (
          <ConfirmationModal
            title="Delete task?"
            description={<>“{draft.title}” will be permanently deleted.</>}
            confirmLabel="Delete task"
            busyLabel="Deleting…"
            variant="danger"
            initialFocus="confirm"
            onCancel={() => setConfirmDelete(false)}
            onConfirm={async () => {
              setBusy(true);
              try {
                await autosave.pause();
                await remove();
                setConfirmDelete(false);
                finishClose();
              } catch (error) {
                autosave.resume();
                throw error;
              } finally {
                setBusy(false);
              }
            }}
          />
        )}
      </aside>
    </div>
  );
}
