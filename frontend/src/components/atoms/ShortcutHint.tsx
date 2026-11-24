export type ShortcutHintKeys = {
  key: string;
  super?: boolean;
  shift?: boolean;
};

/** Visual key hints, not interactive controls. Super follows the host platform. */
export function ShortcutHint({ shortcut }: { shortcut: ShortcutHintKeys }) {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  const keys = [
    ...(shortcut.shift ? [{ label: "Shift", glyph: mac ? "⇧" : "Shift" }] : []),
    ...(shortcut.super
      ? [{ label: mac ? "Command" : "Control", glyph: mac ? "⌘" : "Ctrl" }]
      : []),
    { label: shortcut.key.toUpperCase(), glyph: shortcut.key.toUpperCase() },
  ];
  return (
    <span
      className="shortcut-hint"
      role="img"
      aria-label={keys.map((key) => key.label).join(" + ")}
    >
      {keys.map((key) => (
        <kbd key={key.label} aria-hidden="true">
          {key.glyph}
        </kbd>
      ))}
    </span>
  );
}
