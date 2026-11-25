import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";

// Run the actual TypeScript helper without adding a frontend test framework.
const temporary = await mkdtemp(join(tmpdir(), "altitude-order-"));
try {
  for (const name of ["types", "lib/taskOrder"]) {
    const source = await readFile(
      new URL(`../src/${name}.ts`, import.meta.url),
      "utf8",
    );
    const compiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    await writeFile(
      join(temporary, name.includes("/") ? "order.mjs" : "types.mjs"),
      compiled.replace('"../types"', '"./types.mjs"'),
    );
  }
  const { groupSubtasks, moveItem, compareTasks, paginateCompletedTasks, completedTaskBatchSize } = await import(join(temporary, "order.mjs"));
  assert.deepEqual(moveItem([1, 2, 3, 4], 4, 2), [1, 4, 2, 3]);
  assert.deepEqual(moveItem([1, 2, 3, 4], 1, 3, true), [2, 3, 1, 4]);
  assert.deepEqual(moveItem([1, 2, 3], 1), [2, 3, 1]);
  assert.deepEqual(moveItem([1, 2, 3], 2, 2), [1, 2, 3]);
  assert.deepEqual(moveItem([1, 2, 3], 9, 1), [1, 2, 3]);
  assert.deepEqual(moveItem([1, 2, 3], 1, 9), [1, 2, 3]);
  const tasks = [
    {
      id: 1,
      position: 2,
      title: "Alpha",
      status: "Done",
      priority: "None",
      due_date: null,
    },
    {
      id: 2,
      position: 0,
      title: "Bravo",
      status: "Backlog",
      priority: "High",
      due_date: "2026-12-01",
    },
    {
      id: 3,
      position: 1,
      title: "Charlie",
      status: "In progress",
      priority: "Low",
      due_date: "2026-12-10",
    },
  ];
  const order = (sort, descending = false) =>
    [...tasks].sort(compareTasks(sort, descending)).map((task) => task.id);
  assert.deepEqual(order("custom"), [2, 3, 1]);
  assert.deepEqual(order("az"), [2, 3, 1]);
  assert.deepEqual(order("az", true), [3, 2, 1]);
  assert.deepEqual(order("status"), [2, 3, 1]);
  assert.deepEqual(order("priority"), [2, 3, 1]);
  assert.deepEqual(order("due_date"), [2, 3, 1]);
  assert.deepEqual(order("due_date", true), [3, 2, 1]);
  assert.deepEqual(order("oldest"), [2, 3, 1]);
  assert.deepEqual(order("newest"), [3, 2, 1]);
  assert.deepEqual(
    [...tasks]
      .map((task) => ({ ...task, position: 0 }))
      .sort(compareTasks("custom"))
      .map((task) => task.id),
    [2, 3, 1],
  );
  const mixed = [
    ...tasks,
    { ...tasks[0], id: 4, position: -1, title: "Aardvark", priority: "High", due_date: "2026-01-01" },
  ];
  for (const sort of ["custom", "oldest", "newest", "az", "za", "status", "priority", "due_date"]) {
    for (const descending of [false, true]) {
      const ordered = [...mixed].sort(compareTasks(sort, descending));
      assert.deepEqual(ordered.map((task) => task.status === "Done"), [false, false, true, true]);
    }
  }
  assert.deepEqual([...mixed].sort(compareTasks("az")).map((task) => task.id), [2, 3, 4, 1]);
  assert.deepEqual([...mixed].sort(compareTasks("az", true)).map((task) => task.id), [3, 2, 1, 4]);
  const reopened = tasks.map((task) => task.id === 1 ? { ...task, status: "Backlog" } : task);
  assert.deepEqual(reopened.sort(compareTasks("az")).map((task) => task.id), [1, 2, 3]);
  assert.equal(completedTaskBatchSize, 24);
  const many = Array.from({ length: 75 }, (_, id) => ({ ...tasks[0], id: id + 10 }));
  const open = Array.from({ length: 30 }, (_, id) => ({ ...tasks[1], id: id + 100 }));
  const mixedPages = [...many.slice(0, 5), ...open, ...many.slice(5)];
  for (const [limit, shown, remaining] of [[24, 24, 51], [48, 48, 27], [72, 72, 3], [96, 75, 0]]) {
    const page = paginateCompletedTasks(mixedPages, limit);
    assert.deepEqual(page.tasks.filter((task) => task.status !== "Done"), open);
    assert.deepEqual(page.tasks.filter((task) => task.status === "Done"), many.slice(0, shown));
    assert.equal(page.remainingCompleted, remaining);
  }
  assert.equal(paginateCompletedTasks(open, 24).tasks.length, 30);
  assert.equal(paginateCompletedTasks([], 24).remainingCompleted, 0);
  assert.equal(paginateCompletedTasks(many.slice(0, 24), 24).remainingCompleted, 0);
  assert.equal(paginateCompletedTasks(many.slice(0, 25), 24).remainingCompleted, 1);
  const hierarchy = [
    { ...tasks[0], id: 10 },
    { ...tasks[0], id: 21, parent_id: 20 },
    { ...tasks[0], id: 20 },
    { ...tasks[0], id: 11, parent_id: 10 },
    { ...tasks[0], id: 12, parent_id: 10 },
  ];
  assert.deepEqual(groupSubtasks(hierarchy).map((task) => task.id), [10, 11, 12, 20, 21]);
  assert.deepEqual(groupSubtasks(hierarchy.slice(1, 2)).map((task) => task.id), [21]);
  assert.deepEqual(
    groupSubtasks([hierarchy[1]], hierarchy).map((task) => task.id),
    [20, 21],
  );
  assert.deepEqual(
    groupSubtasks([hierarchy[3], hierarchy[4]], hierarchy).map((task) => task.id),
    [10, 11, 12],
  );
  console.log(
    "PASS: task ordering, insertion, invalid targets, sort directions, completed tasks last, reopening, completed-task pagination, undated tasks, and stable ties.",
  );
} finally {
  await rm(temporary, { recursive: true, force: true });
}
