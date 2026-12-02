import { parseDate } from "./calendar";
import { statuses, type Priority, type Task } from "../types";

export type ImportedTask = Pick<
  Task,
  "title" | "description" | "status" | "priority" | "due_date"
>;

export const taskCsvFields = [
  { key: "title", label: "Title", required: true },
  { key: "description", label: "Description", required: false },
  { key: "status", label: "Status", required: false },
  { key: "priority", label: "Priority", required: false },
  { key: "due_date", label: "Due date", required: false },
] as const;

export type TaskCsvMapping = Record<keyof ImportedTask, number | null>;

const altitudeHeaders = ["ID", ...taskCsvFields.map(({ label }) => label)];
const formulaPrefix = /^[=+@\-\t\r]/;

export function encodeTaskCsv(rows: unknown[][]): string {
  const cell = (value: unknown) => {
    let text = String(value ?? "");
    if (formulaPrefix.test(text) || text.startsWith("'")) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return (
    "\uFEFF" +
    [altitudeHeaders, ...rows]
      .map((row) => row.map(cell).join(","))
      .join("\r\n")
  );
}

const priorities: Priority[] = ["None", "Low", "Medium", "High"];

export function readTaskCsv(source: string) {
  const text = source.replace(/^\uFEFF/, "");
  const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|\r|\n|$)/y;
  const rows: string[][] = [];
  let row: string[] = [];
  let offset = 0;
  while (offset < text.length || row.length > 0) {
    field.lastIndex = offset;
    const match = field.exec(text);
    if (!match)
      throw new Error(`CSV row ${rows.length + 1} has invalid quoting.`);
    const [, quoted, plain, delimiter] = match;
    row.push(quoted === undefined ? plain : quoted.replaceAll('""', '"'));
    offset = field.lastIndex;
    if (delimiter === ",") continue;
    rows.push(row);
    row = [];
  }

  const headerRow = rows.shift() ?? [];
  const altitudeExport =
    source.startsWith("\uFEFF") &&
    headerRow.length === altitudeHeaders.length &&
    altitudeHeaders.every((header, index) => header === headerRow[index]);
  const headers = headerRow.map((header) => header.trim());
  const records = rows.flatMap((cells, index) => {
    if (cells.every((cell) => !cell.trim())) return [];
    const rowNumber = index + 2;
    if (cells.length !== headers.length)
      throw new Error(
        `CSV row ${rowNumber}: The column count does not match the header.`,
      );
    return [{ cells, rowNumber }];
  });
  if (!records.length) throw new Error("The CSV contains no tasks.");

  const normalizedHeaders = headers.map((header) => header.toLowerCase());
  const mapping: TaskCsvMapping = {
    title: null,
    description: null,
    status: null,
    priority: null,
    due_date: null,
  };
  for (const { key, label } of taskCsvFields) {
    const header = label.toLowerCase();
    const first = normalizedHeaders.indexOf(header);
    if (first !== -1 && first === normalizedHeaders.lastIndexOf(header))
      mapping[key] = first;
  }
  return { headers, records, altitudeExport, mapping };
}

export type TaskCsv = ReturnType<typeof readTaskCsv>;

export function mapTaskCsv(
  csv: TaskCsv,
  mapping: TaskCsvMapping,
): ImportedTask[] {
  if (mapping.title === null) throw new Error("Choose a CSV column for Title.");

  return csv.records.map(({ cells, rowNumber }) => {
    const readCell = (key: keyof ImportedTask) => {
      const column = mapping[key];
      const value = column === null ? "" : (cells[column] ?? "");
      if (csv.altitudeExport && value.startsWith("'")) {
        const unescaped = value.slice(1);
        if (formulaPrefix.test(unescaped) || unescaped.startsWith("'"))
          return unescaped;
      }
      return value;
    };
    const fail = (message: string): never => {
      throw new Error(`CSV row ${rowNumber}: ${message}`);
    };
    const rawTitle = readCell("title");
    const description = readCell("description");
    const rawStatus = readCell("status");
    const rawPriority = readCell("priority");
    const rawDate = readCell("due_date");
    const title = rawTitle.trim();
    if (!title || [...rawTitle].length > 240)
      fail("Enter a title of 1–240 characters.");
    if ([...description].length > 10000)
      fail("The description exceeds 10,000 characters.");
    const status =
      statuses.find(
        (value) =>
          value.toLowerCase() === (rawStatus.trim().toLowerCase() || "backlog"),
      ) ?? fail("Use Backlog, In progress, or Done for status.");
    const priority =
      priorities.find(
        (value) =>
          value.toLowerCase() === (rawPriority.trim().toLowerCase() || "none"),
      ) ?? fail("Use None, Low, Medium, or High for priority.");
    const dueDate = rawDate.trim();
    if (dueDate && !parseDate(dueDate))
      fail("Use a valid YYYY-MM-DD due date.");
    return {
      title,
      description,
      status,
      priority,
      due_date: dueDate || null,
    };
  });
}
