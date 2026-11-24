export function formatListNameInput(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/gu, "-")
    .replace(/[^\p{L}\p{N}-]/gu, "")
    .replace(/-+/g, "-");
}

export function normalizeListName(value: string): string {
  return formatListNameInput(value).replace(/^-|-$/g, "");
}
