import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { MarkdownEditor } from "./components/molecules/MarkdownEditor";
import "./style.css";

type EditorPresentation = {
  savedValue: string;
  listColor: string;
  dark: boolean;
  disabled: boolean;
  saving: boolean;
};

type InitialEditorState = EditorPresentation & { value: string };

function AndroidDescriptionEditor({
  initial,
  port,
}: {
  initial: InitialEditorState;
  port: MessagePort;
}) {
  const [value, setValue] = useState(initial.value);
  const [presentation, setPresentation] = useState<EditorPresentation>(initial);

  useEffect(() => {
    port.onmessage = (event: MessageEvent<string>) => {
      setPresentation(JSON.parse(event.data) as EditorPresentation);
    };
  }, [port]);

  useEffect(() => {
    document.documentElement.dataset.theme = presentation.dark
      ? "dark"
      : "light";
  }, [presentation.dark]);

  return (
    <MarkdownEditor
      value={value}
      listColor={presentation.listColor}
      dirty={value !== presentation.savedValue}
      disabled={presentation.disabled}
      saving={presentation.saving}
      onChange={(next) => {
        setValue(next);
        port.postMessage(JSON.stringify({ type: "change", value: next }));
      }}
      onSave={async () => {
        port.postMessage(JSON.stringify({ type: "save", value }));
      }}
      onOpenLink={(url) => {
        port.postMessage(JSON.stringify({ type: "link", value: url }));
      }}
    />
  );
}

const root = document.getElementById("embedded-description");
if (root) {
  window.addEventListener(
    "message",
    (event: MessageEvent<string>) => {
      const port = event.ports[0];
      if (!port) return;
      const initial = JSON.parse(event.data) as InitialEditorState;
      createRoot(root).render(
        <AndroidDescriptionEditor initial={initial} port={port} />,
      );
      new ResizeObserver(() => {
        port.postMessage(
          JSON.stringify({
            type: "height",
            value: Math.ceil(root.getBoundingClientRect().height),
          }),
        );
      }).observe(root);
    },
    { once: true },
  );
}
