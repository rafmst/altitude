import { waitForCompletionFeedback } from "../../lib/completionFeedback";
import type { useDragOrder } from "../../hooks/useDragOrder";
import { isSuperPressed } from "../../lib/keyboardModifiers";
import { Button } from "../atoms/Button";
import { AlignLeft, ArrowUpRight, ChevronDown, Subtasks } from "../atoms/AppIcons";
import { ConfirmationModal } from "./ConfirmationModal";
import { DueDatePicker } from "./DueDatePicker";
import { StatusPicker } from "./StatusPicker";
import { useEffect, useRef, useState, type MouseEventHandler } from "react";
import { listColors } from "../../constants/listAppearance";
import { PriorityPicker } from "./PriorityPicker";
import { StatusIcon } from "../atoms/StatusIcon";
import type { Task, Status, Priority } from "../../types";
export function TaskRow({
  task,
  compactPriority = false,
  showDueDate = true,
  showStatus = true,
  showPriority = true,
  subtaskCount = 0,
  subtasksExpanded = true,
  toggleSubtasks,
  dragProps,
  move,
  taskId,
  selected = false,
  onSelect,
  onHover,
  onContextMenu,
  editRequest = 0,
  showId = false,
  open,
  toggle,
  rename,
  onError,
  changeStatus,
  changePriority,
  changeDueDate,
  autoEdit = false,
  onCancel,
  onCreateNext,
  listColor = listColors[0][1],
}: {
  task: Task;
  compactPriority?: boolean;
  showDueDate?: boolean;
  showStatus?: boolean;
  showPriority?: boolean;
  subtaskCount?: number;
  subtasksExpanded?: boolean;
  toggleSubtasks?: () => void;
  dragProps?: ReturnType<ReturnType<typeof useDragOrder>["itemProps"]>;
  move?: (direction: -1 | 1) => void;
  taskId?: string;
  selected?: boolean;
  onSelect?: (individual: boolean) => void;
  onContextMenu?: MouseEventHandler<HTMLDivElement>;
  editRequest?: number;
  onHover?: (hovered: boolean) => void;
  listColor?: string;
  showId?: boolean;
  autoEdit?: boolean;
  onCancel?: () => void;
  onCreateNext?: (title: string) => Promise<void>;
  open: (title?: string) => void;
  toggle: () => void | Promise<void>;
  rename: (title: string) => Promise<void>;
  onError: (error: unknown) => void;
  changeStatus: (status: Status) => Promise<void>;
  changePriority: (priority: Priority) => Promise<void>;
  changeDueDate: (date: string | null) => Promise<void>;
}) {
  const [title, setTitle] = useState(task.title);
  const [editing, setEditing] = useState(autoEdit);
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const active = useRef(autoEdit);
  const pending = useRef(false);
  const [completing, setCompleting] = useState(false);
  const [toggling, setToggling] = useState(false);
  const toggleRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    setCompleting(false);
    setToggling(false);
    return () => {
      toggleRequest.current?.abort();
      toggleRequest.current = null;
    };
  }, [task.id, task.status]);
  async function toggleWithFeedback() {
    if (toggleRequest.current) return;
    const controller = new AbortController();
    toggleRequest.current = controller;
    setToggling(true);
    try {
      if (task.status !== "Done" && !autoEdit) {
        setCompleting(true);
        if (!(await waitForCompletionFeedback(controller.signal))) return;
      }
      await toggle();
    } catch (error) {
      if (!controller.signal.aborted) onError(error);
    } finally {
      if (toggleRequest.current === controller) {
        toggleRequest.current = null;
        setCompleting(false);
        setToggling(false);
      }
    }
  }
  const [showDiscard, setShowDiscard] = useState(false);
  const discarding = useRef(false);
  useEffect(() => {
    if (!active.current) setTitle(task.title);
  }, [task.title]);
  useEffect(() => {
    if (autoEdit) {
      input.current?.focus();
      input.current?.select();
    }
  }, [autoEdit]);
  useEffect(() => {
    if (!editRequest || pending.current) return;
    active.current = true;
    setEditing(true);
    input.current?.focus();
    input.current?.select();
  }, [editRequest]);
  const cancel = () => {
    active.current = false;
    setEditing(false);
    setTitle(task.title);
    onCancel?.();
  };
  const begin = () => {
    if (pending.current) return;
    active.current = true;
    setEditing(true);
  };
  async function commit(createNext = false) {
    if (!active.current || pending.current || discarding.current) return false;
    const next = title.trim();
    if (!next || next === task.title) {
      cancel();
      return true;
    }
    active.current = false;
    pending.current = true;
    setSaving(true);
    setEditing(false);
    try {
      await (createNext && onCreateNext ? onCreateNext(next) : rename(next));
      setTitle(next);
      return true;
    } catch (error) {
      onError(error);
      if (autoEdit) {
        active.current = true;
        setEditing(true);
        input.current?.focus();
      } else setTitle(task.title);
      return false;
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  return (
    <div
      {...(!editing && !toggling ? dragProps : {})}
      aria-busy={toggling}
      tabIndex={0}
      onKeyDown={(event) => {
        if (
          !editing &&
          event.altKey &&
          (event.key === "ArrowUp" || event.key === "ArrowDown") &&
          move
        ) {
          event.preventDefault();
          event.stopPropagation();
          move(event.key === "ArrowUp" ? -1 : 1);
        }
      }}
      onMouseDownCapture={(event) => {
        if (
          (event.shiftKey || isSuperPressed(event)) &&
          onSelect &&
          event.button === 0
        )
          event.preventDefault();
      }}
      onClickCapture={(event) => {
        if (toggleRequest.current) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if ((event.shiftKey || isSuperPressed(event)) && onSelect) {
          event.preventDefault();
          event.stopPropagation();
          onSelect(isSuperPressed(event));
        }
      }}
      onContextMenu={onContextMenu}
      onMouseEnter={() => onHover?.(true)}
      onMouseLeave={() => onHover?.(false)}
      className={
        "task-row " +
        (task.parent_id != null ? "task-row-subtask " : "") +
        ((task.status === "Done" || completing) ? "completed " : "") +
        (selected ? "task-selected" : "")
      }
    >
      {subtaskCount > 0 && toggleSubtasks && (
        <button type="button" className="subtask-chevron"
          aria-label={`${subtasksExpanded ? "Hide" : "Show"} subtasks: ${task.title}`}
          aria-expanded={subtasksExpanded}
          onClick={toggleSubtasks}>
          <ChevronDown size={14} />
        </button>
      )}
      <StatusIcon
        status={completing ? "Done" : task.status}
        completing={completing}
        disabled={toggling}
        onClick={() => void toggleWithFeedback()}
      />
      <div className="task-name-cell">
        {showId && task.id > 0 && (
          <span className="task-id">{taskId ?? String(task.id)}</span>
        )}
        <div className={"task-title-wrap" + (subtaskCount > 0 ? " task-title-wrap-counted" : "")}>
        <input
          ref={input}
          className={"task-title" + (editing ? " task-title-editing" : "")}
          aria-label={`Task title: ${task.title}`}
          title="Click to rename"
          value={title}
          readOnly={!editing || saving}
          maxLength={240}
          aria-busy={saving}
          onChange={(e) => setTitle(e.target.value)}
          onClick={begin}
          onBlur={() => {
            void commit();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              if (pending.current) return;
              if (autoEdit && title.trim()) {
                discarding.current = true;
                setShowDiscard(true);
              } else {
                cancel();
                input.current?.blur();
              }
            }
            if (e.key === "Enter") {
              e.preventDefault();
              if (e.nativeEvent.isComposing) return;
              if (!active.current) begin();
              else if (autoEdit) void commit(true);
              else input.current?.blur();
            }
            if (e.key === "F2") {
              e.preventDefault();
              begin();
            }
          }}
        />
        {subtaskCount > 0 && (
          <span className={"subtask-count-overlay" + (editing ? " subtask-count-hidden" : "")} aria-hidden={editing || undefined}>
          <span className="task-title-measure" aria-hidden="true">{title || " "}</span>
          <span className="subtask-count" role="img"
            aria-label={`${subtaskCount} ${subtaskCount === 1 ? "subtask" : "subtasks"}`}
            title={`${subtaskCount} ${subtaskCount === 1 ? "subtask" : "subtasks"}`}>
            <Subtasks size={14} /> {subtaskCount}
          </span>
          </span>
        )}
        </div>
        {task.description.trim() && (
          <span
            className="task-description-indicator"
            role="img"
            aria-label="Has description"
            title="Has description"
          >
            <AlignLeft size={14} />
          </span>
        )}
      </div>
      {showDiscard && (
        <ConfirmationModal
          title="Discard unsaved changes?"
          description="Your unsaved changes will be discarded."
          confirmLabel="Discard"
          listColor={listColor}
          initialFocus="confirm"
          onConfirm={cancel}
          onCancel={() => {
            discarding.current = false;
            setShowDiscard(false);
          }}
        />
      )}
      {showStatus && <StatusPicker
        status={task.status}
        label={`Change status: ${task.title}`}
        onChange={changeStatus}
        onError={onError}
      />}
      {showPriority && <PriorityPicker
        iconOnly={compactPriority}
        priority={task.priority}
        label={`Change priority: ${task.title}`}
        onChange={changePriority}
        onError={onError}
      />}
      {showDueDate && <DueDatePicker
        value={task.due_date}
        label={`Due date: ${task.title}`}
        onChange={changeDueDate}
        onError={onError}
      />}
      {!autoEdit && (
        <Button
          className="task-open"
          aria-label={`Open task details: ${task.title}`}
          title="Open task details"
          disabled={saving}
          onMouseDown={(event) => event.preventDefault()}
          onClick={async () => {
            if (pending.current) return;
            const next = title.trim() || task.title;
            if (active.current && !(await commit())) return;
            open(next);
          }}
        >
          <ArrowUpRight size={14} />
        </Button>
      )}
    </div>
  );
}
