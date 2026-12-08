import { TaskImportDialog } from "./components/organisms/TaskImportDialog";
import {
  compareTasks,
  groupSubtasks,
  moveItem,
  paginateCompletedTasks,
  completedTaskBatchSize,
} from "./lib/taskOrder";
import { encodeTaskCsv } from "./lib/taskCsv";
import { parseDate } from "./lib/calendar";
import { useDragOrder } from "./hooks/useDragOrder";
import { listTaskPrefixes, taskReference } from "./lib/taskReferences";
import type { AppTheme } from "./components/molecules/AppearanceSelector";
import { AppSettings } from "./components/organisms/AppSettings";
import { Notifications } from "./components/organisms/Notifications";
import { WorkspaceInvitations } from "./components/organisms/WorkspaceInvitations";
import { WorkspaceSettings } from "./components/organisms/WorkspaceSettings";
import { isSuperPressed } from "./lib/keyboardModifiers";
import { taskSelectionRange } from "./lib/taskSelection";
import { playCompletionSound, prepareCompletionSound } from "./lib/completionSound";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { ConfirmationModal } from "./components/molecules/ConfirmationModal";
import { Button } from "./components/atoms/Button";
import { formatListNameInput, normalizeListName } from "./lib/listName";
import { UserAvatar } from "./components/atoms/UserAvatar";
import { WorkspaceSetup } from "./components/organisms/WorkspaceSetup";
import { WorkspaceWelcome } from "./components/organisms/WorkspaceWelcome";
import { InlineText } from "./components/molecules/InlineText";
import { SidebarLists } from "./components/organisms/SidebarLists";
import { PopupMenu, type PopupItem } from "./components/molecules/PopupMenu";
import { ListIcon } from "./components/atoms/ListIcon";
import { ListAppearancePicker } from "./components/molecules/ListAppearancePicker";
import { AltitudeLogo } from "./components/atoms/AltitudeLogo";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import { useSidebarResize, sidebarMin } from "./hooks/useSidebarResize";
import {
  Copy,
  Search,
  Gear,
  Persons,
  Envelope,
  Hash,
  CircleCheck,
  NewestFirst,
  OldestFirst,
  SortAZ,
  SortZA,
  SidebarToggle,
  Plus,
  SquarePlus,
  Subtasks,
  Calendar,
  ChevronDown,
  LayoutList,
  Columns3,
  SlidersHorizontal,
  MoreHorizontal,
  AlignLeft,
  ArrowUpRight,
  X,
  FolderPlus,
  Check,
  Menu,
  Trash2,
} from "./components/atoms/AppIcons";
import * as api from "./api";
import { AuthScreen } from "./components/organisms/AuthScreen";
import type {
  Workspace,
  WorkspaceInfo,
  WorkspaceInvitation,
  Task,
  TaskList,
  TaskSort,
  ListViewSettings,
} from "./types";
import { statuses } from "./types";
import { TaskRow } from "./components/molecules/TaskRow";
import { TaskDetail } from "./components/organisms/TaskDetail";
export default function App() {
  useEffect(() => {
    const gestures = ["pointerdown", "pointerup", "touchend", "click", "keydown"];
    for (const gesture of gestures)
      document.addEventListener(gesture, prepareCompletionSound, true);
    return () => {
      for (const gesture of gestures)
        document.removeEventListener(gesture, prepareCompletionSound, true);
    };
  }, []);
  const [data, setData] = useState<Workspace>({ lists: [], tasks: [] });
  const [welcomeSound, setWelcomeSound] = useState(true);
  const [mode, setMode] = useState<
    "loading" | "auth" | "setup" | "welcome" | "account"
  >("loading");
  const [collapsedTaskIds, setCollapsedTaskIds] = useState<number[]>([]);
  const [listId, setListId] = useState(0);
  const [taskImport, setTaskImport] = useState<{
    workspaceId: number;
    listId: number;
  } | null>(null);
  const [headerScrolled, setHeaderScrolled] = useState(
    () => window.scrollY > 0,
  );
  useEffect(() => {
    const update = () => setHeaderScrolled(window.scrollY > 0);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  const [workspaceMenuRequest, setWorkspaceMenuRequest] = useState(0);
  const [showInvitations, setShowInvitations] = useState(
    () => new URLSearchParams(window.location.search).get("invitations") === "1",
  );
  const updateInvitations = useCallback((invitations: WorkspaceInvitation[]) => {
    setData((current) => ({ ...current, invitations }));
  }, []);
  const [selectedTaskIds, setSelectedTaskIds] = useState<number[]>([]);
  const selectionAnchor = useRef<number | null>(null);
  const [bulkDelete, setBulkDelete] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const bulkPending = useRef(false);
  const hoveredTask = useRef<Task | null>(null);
  const duplicatingTask = useRef(false);
  const [taskContext, setTaskContext] = useState<{
    task: Task;
    x: number;
    y: number;
    returnFocus: HTMLElement;
    sequence: number;
  } | null>(null);
  const [listContext, setListContext] = useState<{
    list: TaskList;
    x: number;
    y: number;
    returnFocus: HTMLElement;
    sequence: number;
  } | null>(null);
  const contextSequence = useRef(0);
  const selectionContext =
    taskContext !== null &&
    selectedTaskIds.length > 1 &&
    selectedTaskIds.includes(taskContext.task.id);
  const [editRequest, setEditRequest] = useState({ id: 0, sequence: 0 });
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
  const list = data.lists.find((item) => item.id === listId);
  const viewKey = `${data.user?.id ?? "none"}:${data.workspace?.id ?? "none"}:${listId}`;
  const view = list?.view_mode ?? "list";
  const filter = list?.status_filter ?? "all";
  const sort = list?.task_sort ?? "custom";
  const sortDescending = list?.sort_descending ?? false;
  const [search, setSearch] = useState("");
  const [savingListSettings, setSavingListSettings] = useState(false);
  const listSettingsPending = useRef(false);
  const [completedLimit, setCompletedLimit] = useState(completedTaskBatchSize);
  useEffect(() => {
    setCompletedLimit(completedTaskBatchSize);
  }, [viewKey, mode, view, search, filter, sort, sortDescending]);
  const [reordering, setReordering] = useState(false);
  const reorderPending = useRef(false);
  const taskDrag = useDragOrder(
    `task-${data.workspace?.id}-${listId}`,
    (id, target, after) => {
      const status = statuses.find((value) => value === target.status);
      void reorderTasks(id, target.id, after, status);
    },
    reordering || savingListSettings,
  );
  async function saveListSettings(settings: Partial<ListViewSettings>) {
    if (!list || mode !== "account" || listSettingsPending.current || reorderPending.current)
      return;
    const workspace = data.workspace?.id;
    const user = data.user?.id;
    listSettingsPending.current = true;
    setSavingListSettings(true);
    try {
      await api.request(`/lists/${list.id}`, "PATCH", settings);
      setData((current) =>
        current.workspace?.id === workspace && current.user?.id === user
          ? {
              ...current,
              lists: current.lists.map((item) =>
                item.id === list.id ? { ...item, ...settings } : item,
              ),
            }
          : current,
      );
    } catch (error) {
      fail(error);
    } finally {
      listSettingsPending.current = false;
      setSavingListSettings(false);
    }
  }
  function setFilter(status_filter: ListViewSettings["status_filter"]) {
    void saveListSettings({ status_filter });
  }
  function setView(view_mode: ListViewSettings["view_mode"]) {
    void saveListSettings({ view_mode });
  }
  function chooseSort(task_sort: TaskSort) {
    void saveListSettings({ task_sort, sort_descending: false });
  }
  function sortHeader(value: TaskSort) {
    if (sort === value && sortDescending) chooseSort("custom");
    else if (sort === value) void saveListSettings({ task_sort: value, sort_descending: true });
    else chooseSort(value);
  }
  const [task, setTask] = useState<Task | null>(null);
  const [draftTask, setDraftTask] = useState<Task | null>(null);
  const [theme, setTheme] = useState<AppTheme>(() => {
    try {
      const saved = localStorage.getItem("altitude.theme");
      return saved === "dark" || saved === "dark-sidebar" ? saved : "light";
    } catch {
      return "light";
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme =
      theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.sidebarTheme =
      theme === "light" ? "light" : "dark";
    try {
      localStorage.setItem("altitude.theme", theme);
    } catch {
      /* Theme still applies when storage is unavailable. */
    }
  }, [theme]);
  const [settings, setSettings] = useState<
    | { kind: "app"; section?: string }
    | { kind: "workspace"; id: number; section?: string }
    | null
  >(null);
  const [workspaceEditor, setWorkspaceEditor] = useState<{
    initial?: WorkspaceInfo;
  } | null>(null);
  const [modal, setModal] = useState<"list" | "delete-list" | null>(null);
  const [editTaskList, setEditTaskList] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(() => {
    try {
      return localStorage.getItem("altitude.sidebarHidden") === "true";
    } catch {
      return false;
    }
  });
  const [mobile, setMobile] = useState(
    () => window.matchMedia("(max-width:760px)").matches,
  );
  const [showTaskIds, setShowTaskIds] = useState(() => {
    try {
      return localStorage.getItem("altitude.showTaskIds") === "true";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("altitude.sidebarHidden", String(sidebarHidden));
      localStorage.setItem("altitude.showTaskIds", String(showTaskIds));
    } catch {}
  }, [sidebarHidden, showTaskIds]);
  useEffect(() => {
    const media = window.matchMedia("(max-width:760px)");
    const update = () => setMobile(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const expired = () => {
      setData({ lists: [], tasks: [] });
      setListId(0);
      setCollapsedTaskIds([]);
      setTask(null);
      setDraftTask(null);
      setModal(null);
      setWorkspaceEditor(null);
      setTaskImport(null);
      setMode("auth");
    };
    window.addEventListener("altitude:session-expired", expired);
    return () =>
      window.removeEventListener("altitude:session-expired", expired);
  }, []);
  const sidebarResize = useSidebarResize();
  useEffect(() => {
    if (mode !== "account") setSettings(null);
    hoveredTask.current = null;
    setTaskToDelete(null);
    setTaskContext(null);
    setListContext(null);
    setSelectedTaskIds([]);
    selectionAnchor.current = null;
    setBulkDelete(false);
  }, [listId, mode, data.workspace?.id, view, search, filter]);
  useEffect(() => {
    if (
      !selectedTaskIds.length ||
      bulkBusy ||
      bulkDelete ||
      modal ||
      task ||
      workspaceEditor
    )
      return;
    const deselectOutside = (event: PointerEvent) => {
      if (event.button !== 0 || !(event.target instanceof Element)) return;
      const target = event.target;
      if (
        target.closest(
          '.task-selected, .task-selection-bar, .popup-menu, [role="dialog"]',
        )
      )
        return;
      if (
        (event.shiftKey || isSuperPressed(event)) &&
        target.closest(".task-row, .task-card")
      )
        return;
      setSelectedTaskIds([]);
      selectionAnchor.current = null;
    };
    document.addEventListener("pointerdown", deselectOutside, true);
    return () =>
      document.removeEventListener("pointerdown", deselectOutside, true);
  }, [
    selectedTaskIds.length,
    bulkBusy,
    bulkDelete,
    modal,
    task,
    workspaceEditor,
  ]);
  useEffect(() => {
    let active = true;
    api
      .restore()
      .then(async (ok) => {
        if (!active) return;
        if (ok) {
          const w = await api.workspace();
          if (!active) return;
          setData(w);
          setListId(w.lists[0]?.id || 0);
          setMode(w.workspace ? "account" : "setup");
          if (w.invitations?.length) setShowInvitations(true);
        } else setMode("auth");
      })
      .catch(() => {
        if (active) setMode("auth");
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setTask(null);
        setModal(null);
        setSidebar(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
  useEffect(() => {
    if (modal === "delete-list" || (!modal && !task)) return;
    const previous = document.activeElement as HTMLElement | null;
    const panel = document.querySelector<HTMLElement>(
      modal ? ".modal" : ".detail",
    );
    if (!panel) return;
    const focusable = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input, select, textarea, [contenteditable="true"], [tabindex="0"]',
        ),
      );
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const items = focusable();
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    if (!panel.contains(document.activeElement)) focusable()[0]?.focus();
    panel.addEventListener("keydown", trap);
    return () => {
      panel.removeEventListener("keydown", trap);
      if (previous?.isConnected) previous.focus();
    };
  }, [modal, task?.id]);
  const taskShortcutsEnabled =
    mode === "account" &&
    !modal &&
    !taskImport &&
    !task &&
    !taskToDelete &&
    !bulkDelete &&
    !workspaceEditor &&
    !showInvitations &&
    !settings;
  function getHoveredTask() {
    return data.tasks.find(
      (item) => item.id === hoveredTask.current?.id && item.list_id === listId,
    );
  }
  async function duplicateTask(source: Task | undefined) {
    if (!source || duplicatingTask.current) return false;
    duplicatingTask.current = true;
    const workspaceId = data.workspace?.id;
    try {
      const created = await api.request<Task>("/tasks", "POST", {
        list_id: source.list_id,
        parent_id: source.parent_id ?? null,
        title: source.title,
        description: source.description,
        status: source.status,
        priority: source.priority,
        due_date: source.due_date,
      });
      setData((current) =>
        current.workspace?.id === workspaceId
          ? { ...current, tasks: [...current.tasks, created] }
          : current,
      );
      return true;
    } catch (error) {
      fail(error);
      return false;
    } finally {
      duplicatingTask.current = false;
    }
  }
  const workspaceOptions =
    data.workspaces || (data.workspace ? [data.workspace] : []);
  useKeyboardShortcuts([
    ...workspaceOptions.slice(0, 10).map((workspace, index) => ({
      key: String((index + 1) % 10),
      allowInInput: true,
      allowInMenu: true,
      enabled: taskShortcutsEnabled,
      run: () => {
        void switchWorkspace(workspace.id);
      },
    })),
    {
      key: "q",
      super: false,
      enabled: taskShortcutsEnabled,
      run: () => {
        const hovered = getHoveredTask();
        if (hovered) setTask(hovered);
      },
    },
    {
      key: "e",
      super: false,
      enabled: taskShortcutsEnabled,
      run: () => {
        const hovered = getHoveredTask();
        if (!hovered) return;
        if (view === "board") setTask(hovered);
        else
          setEditRequest((current) => ({
            id: hovered.id,
            sequence: current.sequence + 1,
          }));
      },
    },
    {
      key: "c",
      super: false,
      enabled: taskShortcutsEnabled && !bulkBusy,
      run: () => {
        if (selectedTasks.length) {
          setBulkDelete(true);
          return;
        }
        const hovered = getHoveredTask();
        if (hovered) setTaskToDelete(hovered);
      },
    },
    {
      key: "Delete",
      super: false,
      allowInMenu: selectionContext,
      enabled: taskShortcutsEnabled && !bulkBusy && selectedTaskIds.length > 0,
      run: () => {
        if (!selectedTasks.length) return;
        taskContext?.returnFocus.focus();
        setTaskContext(null);
        setBulkDelete(true);
      },
    },
    {
      key: "d",
      super: false,
      enabled: taskShortcutsEnabled && !bulkBusy,
      run: () => {
        if (selectedTasks.length) void duplicateSelection();
        else void duplicateTask(getHoveredTask());
      },
    },
    {
      key: "p",
      shift: true,
      allowInInput: true,
      enabled:
        mode === "account" &&
        !modal &&
        !task &&
        !taskToDelete &&
        !workspaceEditor &&
        !showInvitations &&
        !settings,
      run: () => {
        if (mobile) setSidebar(true);
        else setSidebarHidden(false);
        setWorkspaceMenuRequest((value) => value + 1);
      },
    },
  ]);
  const listPrefixes = listTaskPrefixes(data.lists);
  const matchingTasks = data.tasks
    .filter(
      (t) =>
        t.list_id === listId &&
        (view !== "board" || t.parent_id == null) &&
        t.title.toLowerCase().includes(search.toLowerCase()) &&
        (view === "board" || filter === "all" ||
          (filter === "open" ? t.status !== "Done" : t.status === "Done")),
    )
    .sort(compareTasks(sort, sortDescending));
  const { tasks: paginatedTasks, remainingCompleted } = paginateCompletedTasks(
    matchingTasks,
    view === "board" ? Infinity : completedLimit,
  );
  const tasks = view === "list" ? groupSubtasks(paginatedTasks, data.tasks.filter((item) => item.list_id === listId).sort(compareTasks(sort, sortDescending))) : paginatedTasks;
  const visibleTasks = tasks.filter((item) =>
    item.parent_id == null || !collapsedTaskIds.includes(item.parent_id),
  );
  const subtaskCounts = new Map<number, number>();
  for (const item of data.tasks) {
    if (item.parent_id != null)
      subtaskCounts.set(item.parent_id, (subtaskCounts.get(item.parent_id) ?? 0) + 1);
  }
  const loadMoreCompleted = remainingCompleted > 0 ? (
    <div className="load-completed">
      <Button
        size="small"
        onClick={() => setCompletedLimit((limit) => limit + completedTaskBatchSize)}
      >
        Load {Math.min(completedTaskBatchSize, remainingCompleted)} more completed tasks
      </Button>
      <span role="status">{remainingCompleted} remaining</span>
    </div>
  ) : null;
  const selectedTasks = tasks.filter((item) =>
    selectedTaskIds.includes(item.id),
  );
  function openTaskContext(target: Task, event: MouseEvent<HTMLElement>) {
    event.preventDefault();
    contextSequence.current += 1;
    setTaskContext({
      task: target,
      x: event.clientX,
      y: event.clientY,
      returnFocus: event.currentTarget,
      sequence: contextSequence.current,
    });
  }
  function selectTask(id: number, individual = false) {
    if (individual) {
      selectionAnchor.current = id;
      setSelectedTaskIds((current) =>
        current.includes(id)
          ? current.filter((selectedId) => selectedId !== id)
          : [...current, id],
      );
      return;
    }
    const order =
      view === "board"
        ? statuses.flatMap((status) =>
            tasks.filter((item) => item.status === status),
          )
        : visibleTasks;
    const ids = order.map((item) => item.id);
    if (!ids.includes(id)) return;
    if (!ids.some((item) => item === selectionAnchor.current))
      selectionAnchor.current = id;
    const anchor = selectionAnchor.current;
    setSelectedTaskIds((current) =>
      taskSelectionRange(ids, anchor, id, current),
    );
  }

  async function duplicateSelection() {
    if (bulkPending.current) return;
    bulkPending.current = true;
    setBulkBusy(true);
    try {
      for (const selected of selectedTasks) {
        if (!(await duplicateTask(selected))) break;
      }
    } finally {
      bulkPending.current = false;
      setBulkBusy(false);
    }
  }
  const fail = (e: unknown) =>
    setError(e instanceof Error ? e.message : "Something went wrong");
  async function saveTask(next: Task) {
    const previous = data.tasks.find((item) => item.id === next.id);
    next = await api.request<Task>("/tasks/" + next.id, "PATCH", next);
    if (previous && (previous.status === "Done") !== (next.status === "Done"))
      playCompletionSound(next.status !== "Done");
    setData((d) => ({
      ...d,
      tasks: d.tasks.map((t) => (t.id === next.id ? next : t)),
    }));
  }
  async function patchTask(id: number, patch: Partial<Task>) {
    const previous = data.tasks.find((item) => item.id === id);
    await api.request("/tasks/" + id, "PATCH", patch);
    if (
      previous &&
      patch.status !== undefined &&
      (previous.status === "Done") !== (patch.status === "Done")
    )
      playCompletionSound(patch.status !== "Done");
    setData((d) => ({
      ...d,
      tasks: d.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  }
  async function reorderLists(ids: number[], favorite: boolean) {
    if (reorderPending.current) return;
    reorderPending.current = true;
    setReordering(true);
    const workspace = data.workspace?.id;
    const user = data.user?.id;
    try {
      await api.request("/lists/reorder", "POST", {
        ids,
        is_favorite: favorite,
      });
      const positions = new Map(ids.map((id, index) => [id, index]));
      setData((current) =>
        current.workspace?.id === workspace && current.user?.id === user
          ? {
              ...current,
              lists: current.lists.map((item) => ({
                ...item,
                ...(positions.has(item.id)
                  ? favorite
                    ? { favorite_position: positions.get(item.id) }
                    : { position: positions.get(item.id) }
                  : {}),
              })),
            }
          : current,
      );
    } finally {
      reorderPending.current = false;
      setReordering(false);
    }
  }
  async function reorderTasks(
    id: number,
    target?: number,
    after = false,
    status?: Task["status"],
  ) {
    if (reorderPending.current || listSettingsPending.current || id === target) return;
    const source = data.tasks.find(
      (item) => item.id === id && item.list_id === listId,
    );
    if (!source) return;
    // Include hidden tasks so filters never erase their saved order.
    const ordered = data.tasks
      .filter((item) => item.list_id === listId)
      .sort(compareTasks(sort, sortDescending));
    let destination = target;
    if (target === undefined && status !== undefined) {
      destination = ordered
        .filter((item) => item.status === status && item.id !== id)
        .at(-1)?.id;
      after = true;
    }
    const ids = moveItem(
      ordered.map((item) => item.id),
      id,
      destination,
      after,
    );
    reorderPending.current = true;
    setReordering(true);
    const workspace = data.workspace?.id;
    const user = data.user?.id;
    try {
      await api.request("/tasks/reorder", "POST", {
        ids,
        list_id: listId,
        ...(status ? { moved_id: id, status } : {}),
      });
      if (
        status !== undefined &&
        (source.status === "Done") !== (status === "Done")
      )
        playCompletionSound(status !== "Done");
      const positions = new Map(ids.map((item, index) => [item, index]));
      setData((current) =>
        current.workspace?.id === workspace && current.user?.id === user
          ? {
              ...current,
              lists: current.lists.map((item) =>
                item.id === listId
                  ? { ...item, task_sort: "custom", sort_descending: false }
                  : item,
              ),
              tasks: current.tasks.map((item) =>
                positions.has(item.id)
                  ? {
                      ...item,
                      position: positions.get(item.id),
                      ...(item.id === id && status ? { status } : {}),
                    }
                  : item,
              ),
            }
          : current,
      );
    } catch (error) {
      fail(error);
    } finally {
      reorderPending.current = false;
      setReordering(false);
    }
  }
  function moveTask(id: number, direction: -1 | 1) {
    const source = tasks.find((item) => item.id === id);
    const visible =
      view === "board"
        ? tasks.filter((item) => item.status === source?.status)
        : visibleTasks;
    const target =
      visible[visible.findIndex((item) => item.id === id) + direction];
    if (target) void reorderTasks(id, target.id, direction === 1);
  }
  function newTask(target?: number, status: Task["status"] = "Backlog") {
    if (!target) {
      setEditTaskList(false);
      setModal("list");
      return;
    }
    setSearch("");
    setDraftTask({
      id: -Date.now(),
      list_id: target,
      title: "",
      description: "",
      status,
      priority: "None",
      due_date: null,
    });
  }
  async function createDraftTask(title: string, createNext = false) {
    if (!draftTask) return;
    let created = {
      ...draftTask,
      id: Math.max(0, ...data.tasks.map((t) => t.id)) + 1,
      title,
    };
    created = await api.request<Task>("/tasks", "POST", created);
    setData((d) =>
      d.workspace?.id === data.workspace?.id
        ? { ...d, tasks: [...d.tasks, created] }
        : d,
    );
    setDraftTask((current) =>
      current?.id === draftTask.id
        ? createNext
          ? {
              ...current,
              id: Math.min(-Date.now(), current.id - 1),
              title: "",
              status: current.status,
              priority: "None",
              due_date: null,
            }
          : null
        : current,
    );
  }
  function openTaskImport(targetListId: number) {
    if (data.workspace)
      setTaskImport({ workspaceId: data.workspace.id, listId: targetListId });
  }
  function exportTasks(target: TaskList | undefined = list) {
    if (!target) return;
    const rows = data.tasks
      .filter((t) => t.list_id === target.id)
      .map((t) => [
        taskReference(t, listPrefixes),
        t.title,
        t.description,
        t.status,
        t.priority,
        t.due_date,
      ]);
    const url = URL.createObjectURL(
      new Blob([encodeTaskCsv(rows)], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download =
      (target.name.replace(/[^a-zA-Z0-9_-]/g, "-") || "list") + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function deleteTask() {
    if (!task) return;
    await api.request("/tasks/" + task.id, "DELETE");
    setData((d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== task.id && t.parent_id !== task.id) }));
  }
  async function deleteList() {
    if (!list) throw new Error("This list is no longer available.");
    const deletedId = list.id;
    await api.request("/lists/" + deletedId, "DELETE");
    setData((current) => ({
      ...current,
      lists: current.lists.filter((item) => item.id !== deletedId),
      tasks: current.tasks.filter((item) => item.list_id !== deletedId),
    }));
    setDraftTask((current) =>
      current?.list_id === deletedId ? null : current,
    );
    setTask((current) => (current?.list_id === deletedId ? null : current));
    navigate(data.lists.find((item) => item.id !== deletedId)?.id || 0);
    setModal(null);
  }
  function listActions(
    target: TaskList | undefined,
    showName = false,
  ): PopupItem[] {
    if (!target) return [];
    return [
      {
        id: "new-task",
        label: "New task",
        icon: <SquarePlus size={16} />,
        onSelect: () => {
          navigate(target.id);
          newTask(target.id);
        },
      },
      {
        id: "import",
        label: "Import tasks from CSV",
        onSelect: () => openTaskImport(target.id),
      },
      {
        id: "export",
        label: "Export tasks as CSV",
        icon: <ArrowUpRight size={16} />,
        onSelect: () => exportTasks(target),
      },
      {
        id: "edit",
        label: "Edit list",
        icon: <AlignLeft size={16} />,
        separatorBefore: true,
        onSelect: () => {
          navigate(target.id);
          setEditTaskList(true);
          setError("");
          setModal("list");
        },
      },
      {
        id: "delete-list",
        label: showName ? `Delete “${target.name}”` : "Delete list",
        icon: <Trash2 size={16} />,
        danger: true,
        onSelect: () => {
          navigate(target.id);
          setError("");
          setModal("delete-list");
        },
      },
    ];
  }
  function navigate(id: number) {
    setListId(id);
    setSidebar(false);
    setSearch("");
  }
  async function submitModal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const f = new FormData(event.currentTarget);
    try {
      if (modal === "list") {
        const fields = {
          name: normalizeListName(String(f.get("name"))),
          description: String(f.get("description") ?? ""),
          color: String(f.get("color")),
          icon: String(f.get("icon")),
        };
        if (!fields.name)
          throw new Error(
            "Enter a list name with at least one letter or number.",
          );
        const p = await api.request<TaskList>(
          "/lists" + (editTaskList ? "/" + listId : ""),
          editTaskList ? "PATCH" : "POST",
          fields,
        );
        setData((d) => ({
          ...d,
          lists: editTaskList
            ? d.lists.map((v) =>
                v.id === p.id
                  ? {
                      ...v,
                      name: p.name,
                      description: p.description,
                      color: p.color,
                      icon: p.icon,
                    }
                  : v,
              )
            : [...d.lists, p],
        }));
        navigate(p.id);
      }
      setModal(null);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function loadAccount() {
    const workspace = await api.workspace();
    setData(workspace);
    setListId(workspace.lists[0]?.id || 0);
    setSearch("");
    setError("");
    setMode(workspace.workspace ? "account" : "setup");
    if (workspace.invitations?.length) setShowInvitations(true);
  }
  async function switchWorkspace(id: number) {
    setMode("loading");
    try {
      const workspace = await api.workspace(id);
      setData(workspace);
      setListId(workspace.lists[0]?.id || 0);
      setTask(null);
      setDraftTask(null);
      setModal(null);
      setSearch("");
      setError("");
      setMode("account");
      return true;
    } catch (error) {
      setMode("account");
      fail(error);
      return false;
    }
  }
  async function signOut() {
    await api.signOut();
    setSettings(null);
    setMode("auth");
    setData({ lists: [], tasks: [] });
    setTask(null);
    setDraftTask(null);
    setModal(null);
    setError("");
    setListId(0);
  }
  function navigateSettings(section: string) {
    if (section.startsWith("workspace-") && data.workspace)
      setSettings({ kind: "workspace", id: data.workspace.id, section });
    else setSettings({ kind: "app", section });
  }
  if (showInvitations && (mode === "account" || mode === "setup")) {
    return (
      <WorkspaceInvitations
        onLoaded={updateInvitations}
        onClose={() => {
          setShowInvitations(false);
          const url = new URL(window.location.href);
          if (url.searchParams.has("invitations")) {
            url.searchParams.delete("invitations");
            window.history.replaceState(window.history.state, "", url);
          }
        }}
        onAccepted={async (id) => {
          const next = await api.workspace(id);
          setData(next);
          setListId(next.lists[0]?.id || 0);
          setTask(null);
          setDraftTask(null);
          setModal(null);
          setSearch("");
          setError("");
          setMode("account");
        }}
      />
    );
  }
  if (settings && mode === "account") {
    if (settings.kind === "app")
      return (
        <AppSettings
          section={settings.section ?? "general"}
          onSection={navigateSettings}
          workspaceName={data.workspace?.name}
          canShareWorkspace={data.workspace?.is_owner !== false}
          theme={theme}
          onTheme={setTheme}
          onProfileSaved={(profile) =>
            setData((current) =>
              current.user?.id === profile.id
                ? { ...current, user: profile }
                : current,
            )
          }
          sidebarWidth={sidebarResize.width}
          user={data.user}
          showTaskIds={showTaskIds}
          onShowTaskIds={setShowTaskIds}
          sidebarHidden={sidebarHidden}
          onSidebarHidden={setSidebarHidden}
          onResetSidebar={() => sidebarResize.setWidth(225)}
          onBack={() => setSettings(null)}
          onSignOut={signOut}
        />
      );
    const workspace =
      data.workspaces?.find((item) => item.id === settings.id) ??
      (data.workspace?.id === settings.id ? data.workspace : null);
    if (workspace) {
      const applyRemainingWorkspace = (next: Workspace) => {
        setData(next);
        setListId(next.lists[0]?.id || 0);
        setTask(null);
        setDraftTask(null);
        setModal(null);
        setSettings(null);
        setSearch("");
        setError("");
        setMode(next.workspace ? "account" : "setup");
      };
      return (
        <WorkspaceSettings
          section={settings.section ?? "workspace-general"}
          onSection={navigateSettings}
          sidebarWidth={sidebarResize.width}
          key={workspace.id}
          workspace={workspace}
          currentUserId={data.user?.id}
          lists={data.lists}
          taskCount={data.tasks.length}
          onBack={() => setSettings(null)}
          onOpenList={(id) => {
            navigate(id);
            setSettings(null);
          }}
          onCreateList={() => {
            setSettings(null);
            setEditTaskList(false);
            setModal("list");
          }}
          onDelete={async (confirmationName) => {
            const next = await api.deleteWorkspace(
              workspace.id,
              confirmationName,
            );
            applyRemainingWorkspace(next);
          }}
          onLeave={async (userId) => {
            applyRemainingWorkspace(await api.leaveWorkspace(workspace.id, userId));
          }}
          onSharedChange={(isShared) => {
            const update = (item: WorkspaceInfo) =>
              item.id === workspace.id ? { ...item, is_shared: isShared } : item;
            setData((current) => ({
              ...current,
              workspace: current.workspace && update(current.workspace),
              workspaces: current.workspaces?.map(update),
            }));
          }}
          onSave={async (next) => {
            const saved = await api.request<WorkspaceInfo>(
              `/workspaces/${next.id}`,
              "PATCH",
              next,
            );
            setData((current) => ({
              ...current,
              workspace:
                current.workspace?.id === saved.id ? saved : current.workspace,
              workspaces: current.workspaces?.map((item) =>
                item.id === saved.id ? saved : item,
              ),
            }));
          }}
        />
      );
    }
  }
  if (workspaceEditor)
    return (
      <WorkspaceSetup
        key={workspaceEditor.initial?.id || "new"}
        name={data.user?.name || ""}
        initial={workspaceEditor.initial}
        onCancel={() => setWorkspaceEditor(null)}
        onCreated={async (sound, id) => {
          const workspace = await api.workspace(id);
          setData(workspace);
          setListId(workspace.lists[0]?.id || 0);
          setTask(null);
          setDraftTask(null);
          setSearch("");
          setError("");
          setWorkspaceEditor(null);
          setWelcomeSound(sound);
          setMode(workspaceEditor.initial ? "account" : "welcome");
        }}
      />
    );
  if (mode === "setup")
    return (
      <WorkspaceSetup
        name={data.user?.name || ""}
        onInvitations={() => setShowInvitations(true)}
        onCreated={async (sound, id) => {
          setWelcomeSound(sound);
          const workspace = await api.workspace(id);
          setData(workspace);
          setListId(workspace.lists[0]?.id || 0);
          setMode("welcome");
        }}
      />
    );
  if (mode === "auth") return <AuthScreen onAuthenticated={loadAccount} />;
  if (mode === "loading")
    return (
      <div className="loading">
        <AltitudeLogo className="brand-mark" /> Opening your space…
      </div>
    );
  return (
    <div
      className={
        "app" +
        (sidebarResize.resizing ? " resizing-sidebar" : "") +
        (sidebarHidden ? " sidebar-hidden" : "") +
        ((mobile ? !sidebar : sidebarHidden) ? " sidebar-collapsed" : "")
      }
      style={
        {
          "--sidebar-width": `${sidebarResize.width}px`,
          "--selection-accent": list?.color,
        } as CSSProperties
      }
    >
      {mode === "welcome" && (
        <WorkspaceWelcome
          sound={welcomeSound}
          name={data.workspace?.name || "Your workspace"}
          onComplete={() => setMode("account")}
        />
      )}
      <aside
        inert={
          mode === "welcome" ||
          !!modal ||
          !!task ||
          (mobile ? !sidebar : sidebarHidden)
        }
        id="app-sidebar"
        className={"sidebar " + (sidebar ? "mobile-open" : "")}
      >
        <div className="workspace-name">
          <PopupMenu
            label="Workspace"
            searchable
            openRequest={workspaceMenuRequest}
            matchTriggerWidth
            className="workspace-selector"
            align="start"
            trigger={
              <>
                <span
                  className="workspace-avatar"
                  style={
                    {
                      "--workspace-color": data.workspace?.color || "#9271df",
                    } as CSSProperties
                  }
                >
                  {(data.workspace?.name || "Altitude").charAt(0).toUpperCase()}
                </span>
                {data.workspace?.is_shared && (
                  <span className="workspace-shared-icon" role="img" aria-label="Shared workspace" title="Shared workspace">
                    <Persons size={14} />
                  </span>
                )}
                <strong>{data.workspace?.name || "Altitude"}</strong>
                <ChevronDown size={14} />
              </>
            }
            items={[
              ...workspaceOptions.map((workspace, index) => ({
                id: `workspace-${workspace.id}`,
                label: workspace.is_shared ? `${workspace.name} (shared workspace)` : workspace.name,
                content: (
                  <span className="workspace-option">
                    <span
                      className="workspace-avatar"
                      style={
                        {
                          "--workspace-color": workspace.color,
                        } as CSSProperties
                      }
                    >
                      {workspace.name.charAt(0).toUpperCase()}
                    </span>
                    {workspace.is_shared && (
                      <span className="workspace-shared-icon" role="img" aria-label="Shared workspace" title="Shared workspace">
                        <Persons size={14} />
                      </span>
                    )}
                    {workspace.name}
                  </span>
                ),
                checked: data.workspace?.id === workspace.id,
                hideCheck: true,
                shortcut:
                  index < 10
                    ? { key: String((index + 1) % 10), super: true }
                    : undefined,
                onSelect: () => {
                  void switchWorkspace(workspace.id);
                },
              })),
              ...(data.workspace && data.workspace.is_owner !== false ? [{
                id: "share-workspace",
                label: "Share workspace",
                icon: <Persons size={16} />,
                separatorBefore: true,
                onSelect: () => navigateSettings("workspace-sharing"),
              }] : []),
              {
                id: "workspace-invitations",
                label: data.invitations?.length
                  ? `Workspace invitations (${data.invitations.length})`
                  : "Workspace invitations",
                icon: <Envelope size={16} />,
                onSelect: () => setShowInvitations(true),
              },
              {
                id: "import-tasks",
                label: "Import tasks from CSV",
                onSelect: () => openTaskImport(listId),
              },
              {
                id: "new-workspace",
                label: "Create workspace",
                icon: <Plus size={16} />,
                separatorBefore: true,
                onSelect: () => setWorkspaceEditor({}),
              },
            ]}
          />
          {mode === "account" && data.user && (
            <Notifications
              key={data.user.id}
              onInvitations={() => setShowInvitations(true)}
            />
          )}
        </div>
        <div className="sidebar-search-row">
          <label className="sidebar-search">
            <Search size={15} />
            <input
              aria-label="Search tasks"
              placeholder="Search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        <SidebarLists
          lists={data.lists}
          reorder={reorderLists}
          reordering={reordering}
          onContextMenu={(target, event) => {
            event.preventDefault();
            contextSequence.current += 1;
            setTaskContext(null);
            setListContext({
              list: target,
              x: event.clientX,
              y: event.clientY,
              returnFocus:
                event.currentTarget.querySelector<HTMLButtonElement>(
                  ".list-navigation",
                ) ?? event.currentTarget,
              sequence: contextSequence.current,
            });
          }}
          activeId={listId}
          navigate={navigate}
          onError={fail}
          favorite={async (id, value) => {
            await api.request("/lists/" + id, "PATCH", {
              is_favorite: value,
            });
            setData((d) => ({
              ...d,
              lists: d.lists.map((l) =>
                l.id === id ? { ...l, is_favorite: value } : l,
              ),
            }));
          }}
        />
        <button
          className="new-list"
          onClick={() => {
            setEditTaskList(false);
            setModal("list");
          }}
        >
          <Plus size={15} /> New list
        </button>
        <div className="sidebar-bottom">
          <button
            className="profile"
            aria-label="Open settings"
            title="Settings"
            onClick={() => setSettings({ kind: "app" })}
          >
            <UserAvatar
              key={data.user?.email || ""}
              avatar={data.user?.avatar}
              email={data.user?.email || ""}
              name={data.user?.name || "My account"}
            />
            <span>{data.user?.name || "My account"}</span>
            <Gear size={15} />
          </button>
          <button
            className="icon-button sidebar-toggle"
            aria-label="Hide sidebar"
            aria-expanded={true}
            aria-controls="app-sidebar"
            onClick={() => {
              if (mobile) setSidebar(false);
              else setSidebarHidden(true);
            }}
          >
            <SidebarToggle size={18} />
          </button>
        </div>
        <div
          className="sidebar-resizer"
          role="separator"
          aria-label="Resize sidebar"
          aria-orientation="vertical"
          aria-valuemin={sidebarMin}
          aria-valuemax={sidebarResize.max}
          aria-valuenow={sidebarResize.width}
          tabIndex={0}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            sidebarResize.setResizing(true);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              sidebarResize.setWidth(e.clientX);
          }}
          onPointerUp={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              e.currentTarget.releasePointerCapture(e.pointerId);
            sidebarResize.setResizing(false);
          }}
          onPointerCancel={() => sidebarResize.setResizing(false)}
          onLostPointerCapture={() => sidebarResize.setResizing(false)}
          onDoubleClick={() => sidebarResize.setWidth(225)}
          onKeyDown={(e) => {
            if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
              e.preventDefault();
              sidebarResize.setWidth(
                e.key === "Home"
                  ? sidebarMin
                  : e.key === "End"
                    ? sidebarResize.max
                    : sidebarResize.width + (e.key === "ArrowRight" ? 10 : -10),
              );
            }
          }}
          title="Drag to resize · Double-click to reset"
        />
      </aside>
      {(mobile ? !sidebar : sidebarHidden) && (
        <button
          type="button"
          className="icon-button sidebar-toggle sidebar-restore"
          aria-label="Show sidebar"
          title="Show sidebar"
          aria-expanded={false}
          aria-controls="app-sidebar"
          inert={
            mode !== "account" ||
            !!modal ||
            !!task ||
            !!taskToDelete ||
            bulkDelete
          }
          onClick={() => {
            if (mobile) setSidebar(true);
            else setSidebarHidden(false);
          }}
        >
          <SidebarToggle size={18} />
        </button>
      )}
      <main inert={mode === "welcome" || !!modal || !!task}>
        {data.lists.length > 0 ? (
          <header
            data-tauri-drag-region={
              document.documentElement.classList.contains("linux-window")
                ? undefined
                : true
            }
            className={"topbar" + (headerScrolled ? " topbar-scrolled" : "")}
          >
            <div className="header-title">
              <ListIcon icon={list?.icon || "orbit"} color={list?.color} />
              <h1
                style={{
                  color: list
                    ? `color-mix(in srgb, ${list.color} 35%, var(--list-text-base, #111827))`
                    : undefined,
                }}
              >
                {list?.name || "Lists"}
              </h1>
              <PopupMenu
                label="List actions"
                className="icon-button"
                align="start"
                disabled={!list}
                trigger={<MoreHorizontal size={17} />}
                items={listActions(list)}
              />
              {list && (
                <InlineText
                  key={list.id}
                  value={list.description}
                  label="List description"
                  className="header-description"
                  placeholder="Add a description…"
                  onError={fail}
                  onSave={async (description) => {
                    await api.request("/lists/" + list.id, "PATCH", {
                      description,
                    });
                    setData((d) => ({
                      ...d,
                      lists: d.lists.map((l) =>
                        l.id === list.id ? { ...l, description } : l,
                      ),
                    }));
                  }}
                />
              )}
            </div>
            <div className="header-controls">
              {view === "list" && <PopupMenu
                label={`Filter tasks: ${filter === "all" ? "All tasks" : filter === "open" ? "Open tasks" : "Completed"}`}
                className="filter"
                trigger={
                  <>
                    <SlidersHorizontal size={14} />
                    <span>
                      {filter === "all"
                        ? "Filters"
                        : filter === "open"
                          ? "Open tasks"
                          : "Completed"}
                    </span>
                    <ChevronDown size={12} />
                  </>
                }
                items={[
                  {
                    id: "all",
                    disabled: savingListSettings || reordering,
                    label: "All tasks",
                    checked: filter === "all",
                    onSelect: () => setFilter("all"),
                  },
                  {
                    id: "open",
                    disabled: savingListSettings || reordering,
                    label: "Open tasks",
                    checked: filter === "open",
                    onSelect: () => setFilter("open"),
                  },
                  {
                    id: "done",
                    disabled: savingListSettings || reordering,
                    label: "Completed",
                    checked: filter === "done",
                    onSelect: () => setFilter("done"),
                  },
                ]}
              />}
              <PopupMenu
                label={`View: ${view === "list" ? "List" : "Kanban"}`}
                accentColor={list?.color}
                layout="tiles"
                extraItems={[
                  {
                    id: "task-ids",
                    label: "Show task IDs",
                    icon: <Hash size={16} />,
                    kind: "checkbox",
                    checked: showTaskIds,
                    keepOpen: true,
                    onSelect: () => setShowTaskIds(!showTaskIds),
                  },
                  ...(view === "list" ? [{
                    id: "completed",
                    disabled: savingListSettings || reordering,
                    label: "Show completed tasks",
                    icon: <CircleCheck size={16} />,
                    kind: "checkbox" as const,
                    checked: filter !== "open",
                    keepOpen: true,
                    onSelect: () =>
                      setFilter(filter === "open" ? "all" : "open"),
                  }] : []),
                  {
                    id: "custom",
                    disabled: savingListSettings || reordering,
                    label: "Custom sort",
                    icon: <Menu size={16} />,
                    separatorBefore: true,
                    sectionLabel: "Sort order",
                    checked: sort === "custom",
                    keepOpen: true,
                    onSelect: () => chooseSort("custom"),
                  },
                  {
                    id: "newest",
                    disabled: savingListSettings || reordering,
                    label: "Most recent first",
                    icon: <NewestFirst size={16} />,
                    checked: sort === "newest",
                    keepOpen: true,
                    onSelect: () => chooseSort("newest"),
                  },
                  {
                    id: "oldest",
                    disabled: savingListSettings || reordering,
                    label: "Oldest first",
                    icon: <OldestFirst size={16} />,
                    checked: sort === "oldest",
                    keepOpen: true,
                    onSelect: () => chooseSort("oldest"),
                  },
                  {
                    id: "az",
                    disabled: savingListSettings || reordering,
                    label: "By name A–Z",
                    icon: <SortAZ size={16} />,
                    checked:
                      (sort === "az" && !sortDescending) ||
                      (sort === "za" && sortDescending),
                    keepOpen: true,
                    onSelect: () => chooseSort("az"),
                  },
                  {
                    id: "za",
                    disabled: savingListSettings || reordering,
                    label: "By name Z–A",
                    icon: <SortZA size={16} />,
                    checked:
                      (sort === "za" && !sortDescending) ||
                      (sort === "az" && sortDescending),
                    keepOpen: true,
                    onSelect: () => chooseSort("za"),
                  },
                ]}
                className="view-picker"
                trigger={
                  <>
                    {view === "list" || data.lists.length === 0 ? (
                      <LayoutList size={14} />
                    ) : (
                      <Columns3 size={14} />
                    )}
                    <span>{view === "list" ? "List" : "Kanban"}</span>
                    <ChevronDown size={12} />
                  </>
                }
                items={[
                  {
                    id: "list",
                    disabled: savingListSettings || reordering,
                    label: "List",
                    icon: <LayoutList size={24} />,
                    checked: view === "list",
                    onSelect: () => setView("list"),
                  },
                  {
                    id: "board",
                    disabled: savingListSettings || reordering,
                    label: "Kanban",
                    icon: <Columns3 size={24} />,
                    checked: view === "board",
                    onSelect: () => setView("board"),
                  },
                ]}
              />
            </div>
          </header>
        ) : null}
        <div className="content">
          {error && !modal && (
            <div className="error" role="alert">
              {error}
              <button
                className="icon-button"
                onClick={() => setError("")}
                aria-label="Dismiss error"
              >
                <X size={14} />
              </button>
            </div>
          )}
          {view === "list" ? (
            <div className="task-table">
              {data.lists.length > 0 && (
                <div className="table-head">
                  {(
                    [
                      ["az", "Tasks"],
                      ["status", "Status"],
                      ["priority", "Priority"],
                      ["due_date", "Due date"],
                    ] as const
                  ).map(([value, label]) => (
                    <span key={value}>
                      <button
                        disabled={savingListSettings || reordering}
                        onClick={() => sortHeader(value)}
                        title={`Sort by ${label.toLowerCase()}`}
                        aria-label={`${label}${sort === value ? (sortDescending ? ", descending" : ", ascending") : ""}`}
                      >
                        {label}
                        {sort === value && (
                          <span aria-hidden="true">
                            {sortDescending ? " ↓" : " ↑"}
                          </span>
                        )}
                      </button>
                    </span>
                  ))}
                </div>
              )}
              {visibleTasks.map((t) => (
                <TaskRow
                  key={t.id}
                  dragProps={taskDrag.itemProps(t.id)}
                  move={(direction) => moveTask(t.id, direction)}
                  onHover={(hovered) => {
                    hoveredTask.current = hovered ? t : null;
                  }}
                  onContextMenu={(event) => openTaskContext(t, event)}
                  subtaskCount={subtaskCounts.get(t.id) ?? 0}
                  subtasksExpanded={!collapsedTaskIds.includes(t.id)}
                  toggleSubtasks={() => setCollapsedTaskIds((current) =>
                    current.includes(t.id)
                      ? current.filter((id) => id !== t.id)
                      : [...current, t.id],
                  )}
                  task={t}
                  taskId={taskReference(t, listPrefixes)}
                  selected={selectedTaskIds.includes(t.id)}
                  onSelect={(individual) => selectTask(t.id, individual)}
                  editRequest={
                    editRequest.id === t.id ? editRequest.sequence : 0
                  }
                  showId={showTaskIds}
                  rename={(title) => patchTask(t.id, { title })}
                  changeStatus={(status) => patchTask(t.id, { status })}
                  changePriority={(priority) => patchTask(t.id, { priority })}
                  changeDueDate={(date) => patchTask(t.id, { due_date: date })}
                  onError={fail}
                  open={(title) => setTask({ ...t, title: title ?? t.title })}
                  toggle={() =>
                    patchTask(t.id, {
                      status: t.status === "Done" ? "Backlog" : "Done",
                    })
                  }
                />
              ))}
              {loadMoreCompleted}
              {draftTask && draftTask.list_id === listId && (
                <TaskRow
                  key={draftTask.id}
                  task={draftTask}
                  listColor={list?.color}
                  showId={false}
                  autoEdit
                  onCancel={() => setDraftTask(null)}
                  rename={createDraftTask}
                  onCreateNext={(title) => createDraftTask(title, true)}
                  onError={fail}
                  open={() => {}}
                  toggle={() =>
                    setDraftTask({
                      ...draftTask,
                      status: draftTask.status === "Done" ? "Backlog" : "Done",
                    })
                  }
                  changeStatus={async (status) =>
                    setDraftTask({ ...draftTask, status })
                  }
                  changeDueDate={async (date) =>
                    setDraftTask({ ...draftTask, due_date: date })
                  }
                  changePriority={async (priority) =>
                    setDraftTask({ ...draftTask, priority })
                  }
                />
              )}
              {list ? (
                <button className="add-task" onClick={() => newTask(listId)}>
                  <SquarePlus size={18} />
                  New task
                </button>
              ) : (
                <div className="empty">
                  <FolderPlus size={30} />
                  <h2>Create your first list</h2>
                  <Button
                    variant="default"
                    onClick={() => {
                      setEditTaskList(false);
                      setModal("list");
                    }}
                  >
                    <Plus size={15} />
                    New list
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="board">
              {statuses.map((s) => (
                <section
                  key={s}
                  {...taskDrag.targetProps({ status: s })}
                  className={
                    "board-column column-" +
                    s.toLowerCase().replaceAll(" ", "-")
                  }
                >
                  <div className="board-heading">
                    <span>
                      <strong>{s}</strong>
                      <small>
                        {matchingTasks.filter((t) => t.status === s).length}
                      </small>
                    </span>
                    <button
                      className="icon-button"
                      aria-label={"Add " + s + " task"}
                      onClick={() => newTask(list?.id, s)}
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                  {tasks
                    .filter((t) => t.status === s)
                    .map((t) => (
                      <button
                        key={t.id}
                        {...taskDrag.itemProps(t.id, s)}
                        title="Drag to reorder or change status · Alt + ↑/↓ to move · Alt + ←/→ to change status"
                        onKeyDown={(event) => {
                          if (
                            !event.altKey ||
                            ![
                              "ArrowUp",
                              "ArrowDown",
                              "ArrowLeft",
                              "ArrowRight",
                            ].includes(event.key)
                          )
                            return;
                          event.preventDefault();
                          event.stopPropagation();
                          if (
                            event.key === "ArrowUp" ||
                            event.key === "ArrowDown"
                          )
                            moveTask(t.id, event.key === "ArrowUp" ? -1 : 1);
                          else {
                            const next =
                              statuses[
                                statuses.indexOf(t.status) +
                                  (event.key === "ArrowLeft" ? -1 : 1)
                              ];
                            if (next)
                              void reorderTasks(t.id, undefined, true, next);
                          }
                        }}
                        onMouseEnter={() => {
                          hoveredTask.current = t;
                        }}
                        onMouseLeave={() => {
                          hoveredTask.current = null;
                        }}
                        onContextMenu={(event) => openTaskContext(t, event)}
                        className={
                          "task-card" +
                          (selectedTaskIds.includes(t.id)
                            ? " task-selected"
                            : "")
                        }
                        onMouseDown={(event) => {
                          if (event.shiftKey || isSuperPressed(event))
                            event.preventDefault();
                        }}
                        onClick={(event) => {
                          if (event.shiftKey || isSuperPressed(event))
                            selectTask(t.id, isSuperPressed(event));
                          else setTask(t);
                        }}
                      >
                        <span className="card-id">
                          {taskReference(t, listPrefixes)}
                        </span>
                        <strong>{t.title}</strong>

                        <div>
                          <span
                            className={"priority " + t.priority.toLowerCase()}
                          >
                            {t.priority !== "None" && "⚑ " + t.priority}
                          </span>
                          {t.due_date && (
                            <span className="card-due-date" aria-label={`Due date: ${t.due_date}`}>
                              <Calendar size={14} />
                              <time dateTime={t.due_date}>
                                {parseDate(t.due_date)?.toLocaleDateString(undefined, {
                                  month: "short", day: "numeric",
                                  ...(t.due_date.slice(0, 4) !== String(new Date().getFullYear())
                                    ? { year: "numeric" } : {}),
                                }) ?? t.due_date}
                              </time>
                            </span>
                          )}
                          {(subtaskCounts.get(t.id) ?? 0) > 0 && (
                            <span className="subtask-count" role="img"
                              aria-label={`${subtaskCounts.get(t.id)} subtasks`}
                              title={`${subtaskCounts.get(t.id)} subtasks`}>
                              <Subtasks size={14} />
                              {subtaskCounts.get(t.id)}
                            </span>
                          )}
                        </div>
                      </button>
                    ))}
                  {s === "Done" && loadMoreCompleted}
                  {draftTask &&
                    draftTask.list_id === listId &&
                    draftTask.status === s && (
                      <div className="board-draft">
                        <TaskRow
                          key={draftTask.id}
                          task={draftTask}
                          listColor={list?.color}
                          autoEdit
                          onCancel={() => setDraftTask(null)}
                          rename={createDraftTask}
                          onCreateNext={(title) => createDraftTask(title, true)}
                          onError={fail}
                          open={() => {}}
                          toggle={() =>
                            setDraftTask({
                              ...draftTask,
                              status:
                                draftTask.status === "Done"
                                  ? "Backlog"
                                  : "Done",
                            })
                          }
                          changeStatus={async (status) =>
                            setDraftTask({ ...draftTask, status })
                          }
                          changePriority={async (priority) =>
                            setDraftTask({ ...draftTask, priority })
                          }
                          changeDueDate={async (due_date) =>
                            setDraftTask({ ...draftTask, due_date })
                          }
                        />
                      </div>
                    )}
                  <button
                    className="add-task"
                    onClick={() => newTask(list?.id, s)}
                  >
                    <SquarePlus size={18} />
                    New task
                  </button>
                </section>
              ))}
            </div>
          )}
        </div>
        {selectedTasks.length > 0 && !task && (
          <div
            className="task-selection-bar"
            role="toolbar"
            aria-label="Selected task actions"
          >
            <span role="status">{selectedTasks.length} selected</span>
            <Button
              size="small"
              disabled={bulkBusy || selectedTasks.length !== 1}
              onClick={() => setTask(selectedTasks[0] ?? null)}
            >
              <ArrowUpRight size={14} />
              Details
            </Button>
            <Button
              size="small"
              disabled={bulkBusy || selectedTasks.length !== 1}
              onClick={() => {
                const selected = selectedTasks[0];
                if (!selected) return;
                if (view === "board") setTask(selected);
                else
                  setEditRequest((current) => ({
                    id: selected.id,
                    sequence: current.sequence + 1,
                  }));
              }}
            >
              <AlignLeft size={14} />
              Edit
            </Button>
            <Button
              size="small"
              disabled={bulkBusy}
              onClick={() => {
                void duplicateSelection();
              }}
            >
              <Copy size={14} />
              {bulkBusy ? "Duplicating…" : "Duplicate"}
            </Button>
            <Button
              size="small"
              variant="danger-ghost"
              disabled={bulkBusy}
              onClick={() => setBulkDelete(true)}
            >
              <Trash2 size={14} />
              Delete
            </Button>
            <Button
              size="small"
              aria-label="Clear task selection"
              disabled={bulkBusy}
              onClick={() => {
                setSelectedTaskIds([]);
                selectionAnchor.current = null;
              }}
            >
              <X size={14} />
            </Button>
          </div>
        )}
      </main>
      {mobile && sidebar && mode === "account" && !modal && !task && (
        <button
          type="button"
          className="mobile-sidebar-backdrop"
          aria-label="Close sidebar"
          onClick={() => setSidebar(false)}
        />
      )}
      {mode === "account" &&
        taskImport &&
        data.workspace?.id === taskImport.workspaceId && (
          <TaskImportDialog
            lists={data.lists}
            initialListId={taskImport.listId}
            createList={async (name) => {
              const created = await api.request<TaskList>(
                `/lists?workspace_id=${taskImport.workspaceId}`,
                "POST",
                { name },
              );
              setData((current) =>
                current.workspace?.id === taskImport.workspaceId
                  ? { ...current, lists: [...current.lists, created] }
                  : current,
              );
              return created;
            }}
            createTask={async (id, fields) => {
              const created = await api.request<Task>(
                `/tasks?workspace_id=${taskImport.workspaceId}`,
                "POST",
                { ...fields, list_id: id },
              );
              setData((current) =>
                current.workspace?.id === taskImport.workspaceId
                  ? { ...current, tasks: [...current.tasks, created] }
                  : current,
              );
            }}
            onClose={(id) => {
              setTaskImport(null);
              if (id !== undefined) navigate(id);
            }}
          />
        )}
      {bulkDelete && (
        <ConfirmationModal
          title={
            selectedTasks.length === 1
              ? "Delete task?"
              : "Delete selected tasks?"
          }
          description={`${selectedTasks.length} selected task${selectedTasks.length === 1 ? "" : "s"} will be permanently deleted.`}
          confirmLabel="Delete"
          busyLabel="Deleting…"
          variant="danger"
          initialFocus="confirm"
          onCancel={() => setBulkDelete(false)}
          onConfirm={async () => {
            const workspaceId = data.workspace?.id;
            const selectedIds = new Set(selectedTasks.map((item) => item.id));
            for (const selected of selectedTasks) {
              if (
                selected.parent_id != null &&
                selectedIds.has(selected.parent_id)
              )
                continue;
              await api.request("/tasks/" + selected.id, "DELETE");
              setData((current) =>
                current.workspace?.id === workspaceId
                  ? {
                      ...current,
                      tasks: current.tasks.filter(
                        (item) => item.id !== selected.id && item.parent_id !== selected.id,
                      ),
                    }
                  : current,
              );
              const deletedIds = new Set(
                data.tasks
                  .filter(
                    (item) => item.id === selected.id || item.parent_id === selected.id,
                  )
                  .map((item) => item.id),
              );
              setSelectedTaskIds((current) =>
                current.filter((id) => !deletedIds.has(id)),
              );
            }
            setBulkDelete(false);
            setSelectedTaskIds([]);
            selectionAnchor.current = null;
          }}
        />
      )}
      {listContext && (
        <PopupMenu
          key={listContext.sequence}
          label="List actions"
          trigger={null}
          contextPoint={listContext}
          onDismiss={() => setListContext(null)}
          items={listActions(
            data.lists.find((item) => item.id === listContext.list.id),
            true,
          )}
        />
      )}
      {taskContext && (
        <PopupMenu
          key={taskContext.sequence}
          label={selectionContext ? "Selected task actions" : "Task actions"}
          trigger={null}
          contextPoint={taskContext}
          onDismiss={() => setTaskContext(null)}
          items={
            selectionContext
              ? [
                  {
                    id: "duplicate",
                    label: `Duplicate ${selectedTasks.length} selected tasks`,
                    icon: <Copy size={16} />,
                    disabled: bulkBusy,
                    onSelect: () => void duplicateSelection(),
                  },
                  {
                    id: "delete",
                    label: `Delete ${selectedTasks.length} selected tasks`,
                    icon: <Trash2 size={16} />,
                    danger: true,
                    separatorBefore: true,
                    disabled: bulkBusy,
                    onSelect: () => setBulkDelete(true),
                  },
                ]
              : [
                  {
                    id: "open",
                    shortcut: { key: "Q" },
                    label: "Open details",
                    icon: <ArrowUpRight size={16} />,
                    onSelect: () =>
                      setTask(
                        data.tasks.find((item) => item.id === taskContext.task.id) ??
                          taskContext.task,
                      ),
                  },
                  {
                    id: "edit",
                    shortcut: { key: "E" },
                    label: "Edit task",
                    icon: <AlignLeft size={16} />,
                    onSelect: () => {
                      if (view === "board") setTask(taskContext.task);
                      else
                        setEditRequest((current) => ({
                          id: taskContext.task.id,
                          sequence: current.sequence + 1,
                        }));
                    },
                  },
                  {
                    id: "duplicate",
                    shortcut: { key: "D" },
                    label: "Duplicate task",
                    icon: <Copy size={16} />,
                    onSelect: () => {
                      void duplicateTask(
                        data.tasks.find((item) => item.id === taskContext.task.id),
                      );
                    },
                  },
                  {
                    id: "delete",
                    shortcut: { key: "C" },
                    label: "Delete task",
                    icon: <Trash2 size={16} />,
                    danger: true,
                    separatorBefore: true,
                    onSelect: () => setTaskToDelete(taskContext.task),
                  },
                ]
          }
        />
      )}
      {task && (
        <TaskDetail
          key={task.id}
          task={task}
          taskId={taskReference(task, listPrefixes)}
          parentTask={data.tasks.find((item) => item.id === task.parent_id)}
          listColor={data.lists.find((item) => item.id === task.list_id)?.color}
          subtasks={data.tasks.filter((item) => item.parent_id === task.id)}
          openSubtask={setTask}
          patchSubtask={patchTask}
          addSubtask={async (subtask) => {
            const workspaceId = data.workspace?.id;
            const userId = data.user?.id;
            const created = await api.request<Task>("/tasks", "POST", {
              list_id: task.list_id,
              parent_id: task.id,
              title: subtask.title,
              status: subtask.status,
              priority: subtask.priority,
            });
            setData((current) =>
              current.workspace?.id === workspaceId && current.user?.id === userId
                ? { ...current, tasks: [...current.tasks, created] }
                : current,
            );
          }}
          save={saveTask}
          remove={deleteTask}
          duplicate={async (source) => {
            if (!(await duplicateTask(source)))
              throw new Error("Could not duplicate task. Please try again.");
          }}
          close={() => setTask(null)}
        />
      )}
      {taskToDelete && (
        <ConfirmationModal
          title="Delete task?"
          description={<>“{taskToDelete.title}” and its subtasks will be permanently deleted.</>}
          confirmLabel="Delete task"
          busyLabel="Deleting…"
          variant="danger"
          initialFocus="confirm"
          onCancel={() => setTaskToDelete(null)}
          onConfirm={async () => {
            const id = taskToDelete.id;
            await api.request("/tasks/" + id, "DELETE");
            setData((current) => ({
              ...current,
              tasks: current.tasks.filter((item) => item.id !== id && item.parent_id !== id),
            }));
            hoveredTask.current = null;
            setTaskToDelete(null);
          }}
        />
      )}
      {modal === "delete-list" && (
        <ConfirmationModal
          title="Delete list?"
          description={
            <>“{list?.name}” and all its tasks will be permanently deleted.</>
          }
          confirmLabel="Delete list"
          initialFocus="confirm"
          busyLabel="Deleting…"
          variant="danger"
          onConfirm={deleteList}
          onCancel={() => setModal(null)}
        />
      )}
      {modal === "list" && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!busy) setModal(null);
          }}
        >
          <form
            className="modal confirmation-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="List settings"
            onSubmit={submitModal}
            onClick={(e) => e.stopPropagation()}
          >
            <h2>{editTaskList ? "Edit list" : "New list"}</h2>
            <p>Give your list a name and a little personality.</p>
            <label>
              Name
              <input
                name="name"
                autoFocus
                required
                maxLength={120}
                defaultValue={editTaskList ? list?.name : ""}
                placeholder="e.g. next-steps"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                onChange={(event) => {
                  const input = event.currentTarget;
                  const value = input.value;
                  const start = input.selectionStart ?? value.length;
                  const end = input.selectionEnd ?? start;
                  input.value = formatListNameInput(value);
                  input.setSelectionRange(
                    formatListNameInput(value.slice(0, start)).length,
                    formatListNameInput(value.slice(0, end)).length,
                  );
                }}
              />
            </label>
            {editTaskList && (
              <label>
                Description
                <textarea
                  name="description"
                  maxLength={2000}
                  defaultValue={list?.description || ""}
                  placeholder="What is this space for?"
                />
              </label>
            )}
            <ListAppearancePicker
              randomize={!editTaskList}
              icon={editTaskList ? list?.icon || "orbit" : "orbit"}
              color={editTaskList ? list?.color || "#9271df" : "#9271df"}
            />
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <Button
              variant="default"
              type="submit"
              className="modal-submit"
              disabled={busy}
            >
              {busy ? "Saving…" : editTaskList ? "Save list" : "Create list"}
              <ArrowUpRight size={15} />
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
