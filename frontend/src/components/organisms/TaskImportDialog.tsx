import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import { normalizeListName } from "../../lib/listName";
import {
  mapTaskCsv,
  readTaskCsv,
  taskCsvFields,
  type ImportedTask,
  type TaskCsv,
  type TaskCsvMapping,
} from "../../lib/taskCsv";
import type { TaskList } from "../../types";
import { Button } from "../atoms/Button";

export function TaskImportDialog({
  lists,
  initialListId,
  createList,
  createTask,
  onClose,
}: {
  lists: TaskList[];
  initialListId: number;
  createList: (name: string) => Promise<TaskList>;
  createTask: (listId: number, task: ImportedTask) => Promise<void>;
  onClose: (listId?: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const titleId = useId();
  const [csv, setCsv] = useState<TaskCsv>();
  const [mapping, setMapping] = useState<TaskCsvMapping>();
  const [showMapping, setShowMapping] = useState(false);
  const [destination, setDestination] = useState(
    lists.length ? "existing" : "new",
  );
  const [listId, setListId] = useState(initialListId || lists[0]?.id || 0);
  const [name, setName] = useState("");
  const [targetId, setTargetId] = useState<number>();
  const [imported, setImported] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    const previous = document.activeElement;
    const panel = dialog.current;
    panel?.showModal();
    fileInput.current?.focus();
    return () => {
      panel?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, []);

  async function readFile(file: File | undefined) {
    setCsv(undefined);
    setMapping(undefined);
    setShowMapping(false);
    setError("");
    if (!file) return;
    pending.current = true;
    setBusy(true);
    try {
      const parsed = readTaskCsv(await file.text());
      setCsv(parsed);
      setMapping(parsed.mapping);
      setShowMapping(
        taskCsvFields.some(({ key }) => parsed.mapping[key] === null),
      );
      setName(normalizeListName(file.name.replace(/\.csv$/i, "")));
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not read the CSV.",
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !csv || !mapping || mapping.title === null) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const tasks = mapTaskCsv(csv, mapping);
      let id = targetId;
      if (id === undefined) {
        if (destination === "new") {
          const listName = normalizeListName(name);
          if (!listName || [...listName].length > 120)
            throw new Error(
              "Enter a list name of 1–120 letters, numbers, or dashes.",
            );
          id = (await createList(listName)).id;
        } else {
          if (!lists.some((list) => list.id === listId))
            throw new Error("Choose an existing list.");
          id = listId;
        }
        setTargetId(id);
      }
      for (const [index, task] of tasks.entries()) {
        if (index < imported) continue;
        await createTask(id, task);
        setImported(index + 1);
      }
      onClose(id);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not import the tasks.",
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function close() {
    if (!pending.current) onClose(targetId);
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="modal confirmation-dialog"
      aria-labelledby={titleId}
      aria-busy={busy}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <h2 id={titleId}>Import tasks from CSV</h2>
      <form onSubmit={(event) => void submit(event)}>
        <label>
          CSV file
          <input
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            disabled={busy || targetId !== undefined}
            onChange={(event) => void readFile(event.target.files?.[0])}
          />
        </label>
        {csv && mapping && !showMapping && targetId === undefined && (
          <Button
            size="small"
            className="task-import-map-button"
            onClick={() => setShowMapping(true)}
          >
            Map CSV columns
          </Button>
        )}
        {csv && mapping && showMapping && targetId === undefined && (
          <fieldset className="task-import-mapping" disabled={busy}>
            <legend>Map CSV columns</legend>
            {taskCsvFields.map(({ key, label, required }) => (
              <label key={key}>
                {required ? `${label} (required)` : label}
                <select
                  value={mapping[key] ?? ""}
                  required={required}
                  onChange={(event) => {
                    const value = event.target.value;
                    setMapping({
                      ...mapping,
                      [key]: value === "" ? null : Number(value),
                    });
                    setError("");
                  }}
                >
                  <option value="">
                    {required ? "Choose a column" : "Skip this field"}
                  </option>
                  {csv.headers.map((header, index) => (
                    <option key={index} value={index}>
                      {header &&
                      csv.headers.indexOf(header) ===
                        csv.headers.lastIndexOf(header)
                        ? header
                        : `Column ${index + 1}${header ? ` (${header})` : ""}`}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </fieldset>
        )}
        <label>
          Import destination
          <select
            value={destination}
            disabled={busy || targetId !== undefined}
            onChange={(event) => setDestination(event.target.value)}
          >
            <option value="new">Create a new list</option>
            <option value="existing" disabled={!lists.length}>
              Add to an existing list
            </option>
          </select>
        </label>
        {destination === "new" ? (
          <label>
            New list name
            <input
              value={name}
              disabled={busy || targetId !== undefined}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
        ) : (
          <label>
            Existing list
            <select
              value={listId}
              disabled={busy || targetId !== undefined}
              onChange={(event) => setListId(Number(event.target.value))}
            >
              {lists.map((list) => (
                <option key={list.id} value={list.id}>
                  {list.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {csv && (
          <p role="status">
            {targetId === undefined
              ? `${csv.records.length} ${csv.records.length === 1 ? "task" : "tasks"} in CSV`
              : `${imported} of ${csv.records.length} tasks imported`}
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="confirmation-actions">
          <Button disabled={busy} onClick={close}>
            {targetId === undefined ? "Cancel" : "Close"}
          </Button>
          <Button
            type="submit"
            variant="branded"
            busy={busy}
            disabled={!csv || !mapping || mapping.title === null}
          >
            {targetId === undefined ? "Import tasks" : "Continue import"}
          </Button>
        </div>
      </form>
    </dialog>,
    document.body,
  );
}
