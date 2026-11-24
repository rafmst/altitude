/** Add an inclusive range while preserving the existing visible selection. */
export function taskSelectionRange(
  order: readonly number[],
  anchor: number | null,
  end: number,
  selected: readonly number[] = [],
): number[] {
  const endIndex = order.indexOf(end);
  if (endIndex < 0) return [];
  const startIndex = anchor === null ? -1 : order.indexOf(anchor);
  const range =
    startIndex < 0
      ? [end]
      : order.slice(
          Math.min(startIndex, endIndex),
          Math.max(startIndex, endIndex) + 1,
        );
  const combined = new Set([...selected, ...range]);
  return order.filter((id) => combined.has(id));
}
