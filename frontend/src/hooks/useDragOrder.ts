import { useEffect, useRef, useState, type DragEvent } from "react";

type Target = { id?: number; status?: string };
/** Only accept drags initiated by this surface, never external text or another scope. */
export function useDragOrder(
  kind: string,
  drop: (id: number, target: Target, after: boolean) => void,
  disabled = false,
) {
  const source = useRef<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<{ key: string; after: boolean } | null>(
    null,
  );
  useEffect(() => {
    source.current = null;
    setDragging(null);
    setOver(null);
  }, [kind]);
  const finish = () => {
    source.current = null;
    setDragging(null);
    setOver(null);
  };
  const targetProps = (target: Target) => {
    const key = `${target.id ?? "column"}:${target.status ?? ""}`;
    const accept = (event: DragEvent<HTMLElement>) => {
      if (disabled || source.current === null || source.current === target.id)
        return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = "move";
      const rect = event.currentTarget.getBoundingClientRect();
      const after =
        target.id !== undefined && event.clientY > rect.top + rect.height / 2;
      setOver((current) =>
        current?.key === key && current.after === after
          ? current
          : { key, after },
      );
    };
    return {
      "data-drop":
        over?.key === key
          ? target.id === undefined
            ? "inside"
            : over.after
              ? "after"
              : "before"
          : undefined,
      onDragEnter: accept,
      onDragOver: accept,
      onDrop: (event: DragEvent<HTMLElement>) => {
        if (disabled || source.current === null) return;
        event.preventDefault();
        event.stopPropagation();
        const rect = event.currentTarget.getBoundingClientRect();
        drop(
          source.current,
          target,
          target.id !== undefined && event.clientY > rect.top + rect.height / 2,
        );
        finish();
      },
    };
  };
  return {
    targetProps,
    itemProps: (id: number, status?: string) => ({
      ...targetProps({ id, status }),
      draggable: !disabled,
      "data-dragging": dragging === id || undefined,
      onDragStart: (event: DragEvent<HTMLElement>) => {
        if (disabled) {
          event.preventDefault();
          return;
        }
        source.current = id;
        setDragging(id);
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData(
          `application/x-altitude-${kind}`,
          String(id),
        );
      },
      onDragEnd: finish,
    }),
  };
}
