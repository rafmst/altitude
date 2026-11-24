/** Local date-only helpers: never convert a calendar day through UTC. */
export function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function parseDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1000 || year > 9999) return null;
  const date = new Date(year, month - 1, day, 12);
  return dateKey(date) === value ? date : null;
}
export function shiftMonth(date: Date, offset: number): Date {
  const first = new Date(date.getFullYear(), date.getMonth() + offset, 1, 12);
  return new Date(
    first.getFullYear(),
    first.getMonth(),
    Math.min(
      date.getDate(),
      new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(),
    ),
    12,
  );
}
export function monthDays(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1, 12);
  first.setDate(1 - ((first.getDay() + 6) % 7));
  return Array.from(
    { length: 42 },
    (_, index) =>
      new Date(
        first.getFullYear(),
        first.getMonth(),
        first.getDate() + index,
        12,
      ),
  );
}
