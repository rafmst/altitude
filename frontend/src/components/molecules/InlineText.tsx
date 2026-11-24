import { useEffect, useRef, useState } from "react";
export function InlineText({
  value,
  label,
  onSave,
  onError,
  className = "",
  placeholder = "",
  maxLength = 2000,
}: {
  value: string;
  label: string;
  onSave: (text: string) => Promise<void>;
  onError: (error: unknown) => void;
  className?: string;
  placeholder?: string;
  maxLength?: number;
}) {
  const [text, setText] = useState(value);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!active.current) setText(value);
  }, [value]);
  function cancel() {
    active.current = false;
    setText(value);
    setEditing(false);
  }
  async function save() {
    if (!active.current) return;
    active.current = false;
    setEditing(false);
    const next = text.trim();
    if (next === value) {
      setText(value);
      return;
    }
    setBusy(true);
    try {
      await onSave(next);
      setText(next);
    } catch (error) {
      setText(value);
      onError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <input
      ref={input}
      className={`${className} inline-text ${editing ? "inline-text-editing" : ""}`}
      style={{
        width: `${Math.max(14, Math.min((text || placeholder).length + 2, 90))}ch`,
      }}
      aria-label={label}
      placeholder={placeholder}
      maxLength={maxLength}
      value={text}
      readOnly={!editing || busy}
      aria-busy={busy}
      onClick={() => {
        if (!busy) {
          active.current = true;
          setEditing(true);
        }
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        void save();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          cancel();
          input.current?.blur();
        }
        if (e.key === "Enter") {
          e.preventDefault();
          if (active.current) input.current?.blur();
          else {
            active.current = true;
            setEditing(true);
          }
        }
      }}
    />
  );
}
