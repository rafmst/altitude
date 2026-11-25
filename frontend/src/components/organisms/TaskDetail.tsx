import { TaskRow } from "../molecules/TaskRow";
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
  Subtasks,
  SquarePlus,
} from "../atoms/AppIcons";
import type { Task } from "../../types";
const MarkdownEditor = lazy(async () => {
  const { MarkdownEditor } = await import("../molecules/MarkdownEditor");
  return { default: MarkdownEditor };
});

export function TaskDetail({
  task,
  taskId,
  parentTask,
  subtasks,
  openSubtask,
  addSubtask,
  patchSubtask,
  listColor,
  save,
  remove,
  duplicate,
  close: onClose,
}: {
  task: Task;
  parentTask?: Task;
  subtasks: Task[];
  openSubtask: (task: Task) => void;
  addSubtask: (task: Task) => Promise<void>;
  patchSubtask: (id: number, patch: Partial<Task>) => Promise<void>;
  taskId?: string;
  listColor?: string;
  save: (t: Task) => Promise<void>;
  remove: () => Promise<void>;
  duplicate: (task: Task) => Promise<void>;
  close: () => void;
}) {
  const [draftSubtask, setDraftSubtask] = useState<Task | null>(null);
  const addingSubtask = useRef(false);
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
  function newSubtask(): Task {
    return {
      id: -Date.now(), parent_id: task.id, list_id: task.list_id,
      title: "", description: "", status: "Backlog", priority: "None", due_date: null,
    };
  }
  async function createSubtask(title: string, createNext = false) {
    if (!draftSubtask || addingSubtask.current) return;
    addingSubtask.current = true;
    setBusy(true);
    setError("");
    try {
      await addSubtask({ ...draftSubtask, title });
      setDraftSubtask(createNext ? newSubtask() : null);
    } finally {
      addingSubtask.current = false;
      setBusy(false);
    }
  }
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
          {parentTask && (
            <div className="task-parent" aria-label={`Subtask of ${parentTask.title}`}>
              <Subtasks size={15} />
              <span className="task-parent-label">Subtask of</span>
              <button
                type="button"
                className="task-parent-title"
                title={`Open main task: ${parentTask.title}`}
                aria-label={`Open main task: ${parentTask.title}`}
                disabled={busy || descriptionSaving || closing}
                onClick={async () => {
                  if (descriptionDirty) {
                    setError("Save your description before opening the main task.");
                    return;
                  }
                  if (await autosave.flush()) openSubtask(parentTask);
                }}
              >
                {parentTask.title}
              </button>
            </div>
          )}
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
          {task.parent_id == null && (
            <section className="subtasks" aria-label="Subtasks">
              <h3>Subtasks</h3>
              <div className="subtask-table">
              {subtasks.map((child) => (
                <TaskRow key={child.id} task={child} listColor={listColor} showStatus={false} showPriority={false} showDueDate={false}
                  onError={(error) => setError(error instanceof Error ? error.message : "Could not update subtask.")}
                  rename={(title) => patchSubtask(child.id, { title })}
                  toggle={() => patchSubtask(child.id, { status: child.status === "Done" ? "Backlog" : "Done" })}
                  changeStatus={(status) => patchSubtask(child.id, { status })}
                  changePriority={(priority) => patchSubtask(child.id, { priority })}
                  changeDueDate={(due_date) => patchSubtask(child.id, { due_date })}
                  open={() => {
                    void (async () => {
                      if (busy || closing) return;
                      if (descriptionDirty) {
                        setError("Save your description before opening a subtask.");
                        return;
                      }
                      if (await autosave.flush()) openSubtask(child);
                    })();
                  }}
                />
              ))}
              {draftSubtask && (
                <TaskRow key={draftSubtask.id} task={draftSubtask} listColor={listColor}
                  autoEdit showStatus={false} showPriority={false} showDueDate={false}
                  onCancel={() => setDraftSubtask(null)}
                  rename={createSubtask}
                  onCreateNext={(title) => createSubtask(title, true)}
                  onError={(error) => setError(error instanceof Error ? error.message : "Could not add subtask.")}
                  open={() => {}}
                  toggle={() => setDraftSubtask((current) => current ? { ...current, status: current.status === "Done" ? "Backlog" : "Done" } : current)}
                  changeStatus={async (status) => setDraftSubtask((current) => current ? { ...current, status } : current)}
                  changePriority={async (priority) => setDraftSubtask((current) => current ? { ...current, priority } : current)}
                  changeDueDate={async (due_date) => setDraftSubtask((current) => current ? { ...current, due_date } : current)}
                />
              )}
              </div>
              <button type="button" className="add-task" disabled={busy || closing || draftSubtask !== null}
                onClick={() => setDraftSubtask(newSubtask())}>
                <SquarePlus size={18} />
                New subtask
              </button>
            </section>
          )}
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
            description={<>“{draft.title}” and its subtasks will be permanently deleted.</>}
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
