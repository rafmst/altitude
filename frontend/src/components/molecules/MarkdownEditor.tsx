import { Button } from "../atoms/Button";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { descriptionExtensions } from "../../lib/descriptionEditor";
import { isSuperPressed } from "../../lib/keyboardModifiers";

export function MarkdownEditor({
  value,
  listColor,
  onChange,
  onSave,
  onOpenLink,
  dirty,
  saving = false,
  disabled = false,
  maxLength = 10000,
}: {
  value: string;
  listColor?: string;
  onChange: (value: string) => void;
  onSave: () => Promise<void>;
  onOpenLink?: (url: string) => void;
  dirty: boolean;
  saving?: boolean;
  disabled?: boolean;
  maxLength?: number;
}) {
  const [message, setMessage] = useState("");
  const initial = useRef(value);
  const emitted = useRef(value);
  const callbacks = useRef({ onChange, onOpenLink });
  callbacks.current = { onChange, onOpenLink };
  const showLimit = useCallback(
    () =>
      setMessage(
        `Descriptions can contain up to ${maxLength.toLocaleString()} characters.`,
      ),
    [maxLength],
  );
  const extensions = useMemo(
    () => descriptionExtensions(maxLength, showLimit),
    [maxLength, showLimit],
  );
  const editor = useEditor({
    extensions,
    content: initial.current,
    contentType: "markdown",
    editable: !disabled,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "rich-description",
        role: "textbox",
        "aria-label": "Task description",
        "aria-multiline": "true",
        "aria-readonly": String(disabled),
      },
      handleClick(_view, _position, event) {
        if (!isSuperPressed(event) || !(event.target instanceof Element))
          return false;
        const link = event.target.closest("a");
        if (!link || !/^(?:https?|mailto):/i.test(link.href)) return false;
        event.preventDefault();
        if (callbacks.current.onOpenLink)
          callbacks.current.onOpenLink(link.href);
        else window.open(link.href, "_blank", "noopener,noreferrer");
        return true;
      },
    },
    onUpdate({ editor }) {
      const next = editor.getMarkdown();
      if (next.length > maxLength) showLimit();
      else setMessage("");
      emitted.current = next;
      callbacks.current.onChange(next);
    },
  });
  useEffect(() => {
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);
  useEffect(() => {
    if (!editor || value === emitted.current) return;
    emitted.current = value;
    editor.commands.setContent(value, {
      contentType: "markdown",
      emitUpdate: false,
    });
  }, [editor, value]);
  return (
    <div className="description-editor">
      <EditorContent editor={editor} />
      <div className="description-save-actions">
        <Button
          variant="branded"
          listColor={listColor}
          size="small"
          disabled={disabled || !dirty}
          busy={saving}
          onMouseDown={(event) => {
            // Keep the editor focused so its focus-only Save action stays visible through the click.
            event.preventDefault();
          }}
          onClick={() => {
            void onSave();
          }}
        >
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
      {message && (
        <p className="description-editor-error" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}
