import { statuses, type Task } from "../types";

export type TaskSort =
  | "custom"
  | "oldest"
  | "newest"
  | "az"
  | "za"
  | "status"
  | "priority"
  | "due_date";
export function compareTasks(sort: TaskSort, descending = false) {
  return (a: Task, b: Task) => {
    // Completion grouping takes precedence over every sort direction.
    const completion = Number(a.status === "Done") - Number(b.status === "Done");
    if (completion) return completion;
    let order = 0;
    switch (sort) {
      case "custom":
        order = (a.position ?? a.id) - (b.position ?? b.id);
        break;
      case "oldest":
        order = a.id - b.id;
        break;
      case "newest":
        order = b.id - a.id;
        break;
      case "az":
        order = a.title.localeCompare(b.title);
        break;
      case "za":
        order = b.title.localeCompare(a.title);
        break;
      case "status":
        order = statuses.indexOf(a.status) - statuses.indexOf(b.status);
        break;
      case "priority": {
        const priorities = ["High", "Medium", "Low", "None"];
        order = priorities.indexOf(a.priority) - priorities.indexOf(b.priority);
        break;
      }
      case "due_date":
        // Undated tasks remain last in either direction.
        if (!a.due_date || !b.due_date)
          return a.due_date ? -1 : b.due_date ? 1 : a.id - b.id;
        order = a.due_date.localeCompare(b.due_date);
    }
    return (descending ? -order : order) || a.id - b.id;
  };
}

export function moveItem(
  ids: number[],
  source: number,
  target?: number,
  after = false,
): number[] {
  if (!ids.includes(source) || source === target) return ids;
  const next = ids.filter((id) => id !== source);
  const index = target === undefined ? next.length : next.indexOf(target);
  if (index < 0) return ids;
  next.splice(index + (target !== undefined && after ? 1 : 0), 0, source);
  return next;
}

export const completedTaskBatchSize = 24;

/** Keep every open task and reveal completed tasks in batches after filtering/sorting. */
export function paginateCompletedTasks(tasks: Task[], limit: number) {
  let completed = 0;
  const visible = tasks.filter(
    (task) => task.status !== "Done" || ++completed <= limit,
  );
  return { tasks: visible, remainingCompleted: Math.max(0, completed - limit) };
}

/** Include parent context for filtered/paginated children and keep siblings together. */
export function groupSubtasks(tasks: Task[], allTasks: Task[] = tasks) {
  const visibleIds = new Set(tasks.map((task) => task.id));
  const parentIds = new Set(tasks.flatMap((task) =>
    task.parent_id != null ? [task.parent_id] : [],
  ));
  const contextualParents = allTasks.filter((task) =>
    parentIds.has(task.id) && !visibleIds.has(task.id),
  );
  tasks = [...tasks, ...contextualParents];
  const ids = new Set(tasks.map((task) => task.id));
  const children = new Map<number, Task[]>();
  for (const task of tasks) {
    if (task.parent_id != null && ids.has(task.parent_id)) {
      const siblings = children.get(task.parent_id) ?? [];
      siblings.push(task);
      children.set(task.parent_id, siblings);
    }
  }
  return tasks.flatMap((task) =>
    task.parent_id != null && ids.has(task.parent_id)
      ? []
      : [task, ...(children.get(task.id) ?? [])],
  );
}
