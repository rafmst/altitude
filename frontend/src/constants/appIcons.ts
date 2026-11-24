export const icons = [
  { id: "dark-colour", label: "Dark · Colour", description: "Default" },
  { id: "white-colour", label: "White · Colour", description: "" },
  { id: "dark-white", label: "Dark · White", description: "" },
  { id: "white-black", label: "White · Black", description: "" },
] as const;
export type AppIcon = (typeof icons)[number]["id"];
export const defaultIcon: AppIcon = "dark-colour";
const preference = "altitude.appIcon";
export function isAppIcon(value: unknown): value is AppIcon {
  return icons.some((icon) => icon.id === value);
}
export function savedBrowserIcon(): AppIcon {
  try {
    const saved = localStorage.getItem(preference);
    return isAppIcon(saved) ? saved : defaultIcon;
  } catch {
    return defaultIcon;
  }
}
export function updateFavicon(icon: AppIcon) {
  for (const link of document.querySelectorAll<HTMLLinkElement>(
    'link[rel="icon"]',
  )) {
    link.href = `/icons/options/${icon}.png`;
    link.type = "image/png";
    link.removeAttribute("sizes");
  }
}
