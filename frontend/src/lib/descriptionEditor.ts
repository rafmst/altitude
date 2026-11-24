import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import Placeholder from "@tiptap/extension-placeholder";

export function descriptionExtensions(limit: number, onLimit: () => void) {
  const WritingBehavior = Extension.create({
    name: "descriptionWriting",
    priority: 1001,
    addKeyboardShortcuts() {
      return {
        Enter: () => {
          const { $from, empty } = this.editor.state.selection;
          if (
            !empty ||
            $from.parent.type.name !== "paragraph" ||
            $from.parentOffset !== $from.parent.content.size
          )
            return false;
          const fence = /^(?:```|~~~)([a-zA-Z0-9_+-]*)$/.exec(
            $from.parent.textContent,
          );
          if (!fence) return false;
          return this.editor
            .chain()
            .deleteRange({ from: $from.start(), to: $from.end() })
            .setCodeBlock({ language: fence[1] || "" })
            .run();
        },
      };
    },
    addProseMirrorPlugins() {
      const editor = this.editor;
      return [
        new Plugin({
          filterTransaction(transaction) {
            if (!transaction.docChanged || !editor.markdown) return true;
            const next = editor.markdown.serialize(
              transaction.doc.toJSON(),
            ).length;
            const previous = editor.markdown.serialize(
              editor.state.doc.toJSON(),
            ).length;
            if (next > limit && next > previous) {
              onLimit();
              return false;
            }
            return true;
          },
          props: {
            handlePaste(_view, event) {
              const text = event.clipboardData?.getData("text/plain");
              if (
                !text ||
                editor.isActive("codeBlock") ||
                editor.isActive("code")
              )
                return false;
              const markdown =
                /^(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|```|~~~|>\s)|\*\*[^*]+\*\*|(?<!\*)\*[^*\n]+\*(?!\*)|`[^`\n]+`|\[[^\]]+\]\([^)]+\)/m.test(
                  text,
                );
              if (!markdown) return false;
              editor.commands.insertContent(text, { contentType: "markdown" });
              return true;
            },
          },
        }),
      ];
    },
  });
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: {
        openOnClick: false,
        enableClickSelection: true,
        markdownLinks: true,
        defaultProtocol: "https",
        isAllowedUri: (url, context) =>
          context.defaultValidate(url) &&
          (!/^[a-z][a-z\d+.-]*:/i.test(url) ||
            /^(?:https?|mailto):/i.test(url)),
        HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
      },
    }),
    // No image/table nodes are registered; retain table syntax as ordinary text.
    Markdown.configure({ markedOptions: { gfm: false } }),
    Placeholder.configure({ placeholder: "Add a little more detail…" }),
    WritingBehavior,
  ];
}
