import type { Task, TaskList } from "../types";

/** Assign prefixes in creation order, independently of list sorting or favorites. */
export function listTaskPrefixes(
  lists: readonly Pick<TaskList, "id" | "name">[],
): Map<number, string> {
  const prefixes = new Map<number, string>();
  const used = new Set<string>();
  for (const list of [...lists].sort((a, b) => a.id - b.id)) {
    const letters = Array.from(
      list.name.normalize("NFKD").replace(/\p{M}/gu, "").toUpperCase(),
    ).filter((letter) => /^\p{L}$/u.test(letter));
    const initial = letters[0] || "L";
    let prefix = !used.has(initial)
      ? initial
      : letters
          .slice(1)
          .map((letter) => initial + letter)
          .find((candidate) => !used.has(candidate));
    // A short or repeated name may run out of letters. Reserve another letter
    // instead of producing a duplicate or growing beyond two letters.
    if (!prefix) {
      for (let point = 65; point <= 0x10ffff; point++) {
        const letter = String.fromCodePoint(point);
        if (!/^\p{Lu}$/u.test(letter)) continue;
        const candidate = initial + letter;
        if (!used.has(candidate)) {
          prefix = candidate;
          break;
        }
      }
    }
    if (!prefix)
      throw new Error("No task reference prefix is available for this list.");
    used.add(prefix);
    prefixes.set(list.id, prefix);
  }
  return prefixes;
}

export function taskReference(
  task: Pick<Task, "id" | "list_id">,
  prefixes: ReadonlyMap<number, string>,
): string {
  const prefix = prefixes.get(task.list_id);
  return prefix ? `${prefix}-${task.id}` : String(task.id);
}
