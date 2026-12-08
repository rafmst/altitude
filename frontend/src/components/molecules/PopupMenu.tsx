import { ShortcutHint, type ShortcutHintKeys } from "../atoms/ShortcutHint";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check } from "../atoms/AppIcons";
export type PopupItem = {
  id: string;
  label: string;
  shortcut?: ShortcutHintKeys;
  icon?: ReactNode;
  content?: ReactNode;
  checked?: boolean;
  hideCheck?: boolean;
  disabled?: boolean;
  danger?: boolean;
  separatorBefore?: boolean;
  sectionLabel?: string;
  onSelect: () => void;
  keepOpen?: boolean;
  kind?: "radio" | "checkbox";
  secondaryAction?: { label: string; icon: ReactNode; onSelect: () => void };
};
/** Shared anchored menu: portal placement, outside dismissal and keyboard navigation. */
export function PopupMenu({
  label,
  trigger,
  items,
  className = "",
  align = "end",
  disabled = false,
  layout = "list",
  extraItems = [],
  matchTriggerWidth = false,
  accentColor,
  openRequest = 0,
  searchable = false,
  contextPoint,
  onDismiss,
}: {
  label: string;
  trigger: ReactNode;
  items: PopupItem[];
  className?: string;
  align?: "start" | "end";
  disabled?: boolean;
  layout?: "list" | "tiles";
  extraItems?: PopupItem[];
  matchTriggerWidth?: boolean;
  accentColor?: string;
  openRequest?: number;
  searchable?: boolean;
  contextPoint?: { x: number; y: number; returnFocus: HTMLElement };
  onDismiss?: () => void;
}) {
  const [open, setOpen] = useState(!!contextPoint);
  const [query, setQuery] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  // A remount after workspace loading must not replay an already-used request.
  const lastOpenRequest = useRef(openRequest);
  useLayoutEffect(() => {
    if (lastOpenRequest.current === openRequest) return;
    lastOpenRequest.current = openRequest;
    if (openRequest) {
      setQuery("");
      setOpen(true);
    }
  }, [openRequest]);
  const [position, setPosition] = useState({
    top: 0,
    left: 0,
    ready: false,
    width: 0,
  });
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const startAtEnd = useRef(false);
  const id = useId();
  const close = (restore = false) => {
    setOpen(false);
    if (restore) (contextPoint?.returnFocus ?? button.current)?.focus();
    onDismiss?.();
  };
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const anchor = button.current?.getBoundingClientRect();
      const menu = panel.current;
      if ((!anchor && !contextPoint) || !menu) return;
      const bounds = menu.getBoundingClientRect();
      const width =
        matchTriggerWidth && anchor
          ? Math.min(anchor.width, window.innerWidth - 16)
          : bounds.width;
      const left = Math.max(
        8,
        Math.min(
          contextPoint
            ? contextPoint.x
            : anchor
              ? align === "end"
                ? anchor.right - width
                : anchor.left
              : 8,
          window.innerWidth - width - 8,
        ),
      );
      const below = contextPoint ? contextPoint.y : (anchor?.bottom ?? 0) + 6;
      const top =
        below + bounds.height <= window.innerHeight - 8
          ? below
          : Math.max(
              8,
              (contextPoint ? window.innerHeight - 8 : (anchor?.top ?? 8) - 6) -
                bounds.height,
            );
      setPosition({ left, top, ready: true, width });
    };
    update();
    const outside = (e: PointerEvent) => {
      if (
        !panel.current?.contains(e.target as Node) &&
        !button.current?.contains(e.target as Node)
      )
        close();
    };
    const observer = new ResizeObserver(update);
    if (panel.current) observer.observe(panel.current);
    if (button.current) observer.observe(button.current);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, align, matchTriggerWidth, contextPoint]);
  useLayoutEffect(() => {
    if (!open || !position.ready) return;
    const enabled = panel.current?.querySelectorAll<HTMLButtonElement>(
      '[role^="menuitem"]:not(:disabled)',
    );
    if (searchable) {
      searchInput.current?.focus();
      return;
    }
    if (enabled?.length)
      enabled[startAtEnd.current ? enabled.length - 1 : 0].focus();
    else panel.current?.focus();
  }, [open, position.ready, searchable]);
  function renderItem(item: PopupItem, tile: boolean) {
    return (
      <div key={item.id}>
        {item.separatorBefore && (
          <div role="separator" className="popup-divider" />
        )}
        {item.sectionLabel && (
          <div className="popup-section-label">{item.sectionLabel}</div>
        )}
        <div className={item.secondaryAction ? "popup-action-row" : undefined}>
          <button
            type="button"
            role={
              item.checked === undefined
                ? "menuitem"
                : item.kind === "checkbox"
                  ? "menuitemcheckbox"
                  : "menuitemradio"
            }
            aria-checked={item.checked}
            tabIndex={-1}
            disabled={item.disabled}
            className={
              (tile ? "popup-view-tile" : "popup-item") +
              (item.danger ? " popup-item-danger" : "")
            }
            onClick={() => {
              if (!item.keepOpen) close(true);
              item.onSelect();
            }}
          >
            {item.icon && <span className="popup-item-icon">{item.icon}</span>}
            <span>{item.content || item.label}</span>
            {item.shortcut && !item.secondaryAction && (
              <ShortcutHint shortcut={item.shortcut} />
            )}
            {!tile && !item.hideCheck && (!item.shortcut || item.checked) && (
              <span className="popup-check">
                {item.checked && <Check size={14} />}
              </span>
            )}
          </button>
          {item.secondaryAction && (
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              className="popup-secondary-action"
              aria-label={item.secondaryAction.label}
              title={item.secondaryAction.label}
              disabled={item.disabled}
              onClick={() => {
                close(true);
                item.secondaryAction?.onSelect();
              }}
            >
              {item.secondaryAction.icon}
            </button>
          )}
          {item.secondaryAction && item.shortcut && (
            <ShortcutHint shortcut={item.shortcut} />
          )}
        </div>
      </div>
    );
  }
  return (
    <>
      {!contextPoint && (
        <button
          ref={button}
          type="button"
          className={className}
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          disabled={disabled}
          onClick={() => {
            startAtEnd.current = false;
            setQuery("");
            setOpen(!open);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              startAtEnd.current = e.key === "ArrowUp";
              setOpen(true);
            }
          }}
        >
          {trigger}
        </button>
      )}
      {open &&
        createPortal(
          <div
            ref={panel}
            id={id}
            role="menu"
            tabIndex={-1}
            aria-label={label}
            className={
              "popup-menu" +
              (position.ready ? " popup-menu-ready" : "") +
              (layout === "tiles" ? " popup-view-menu" : "")
            }
            style={{
              ...{ "--popup-accent": accentColor },
              width: matchTriggerWidth ? position.width : undefined,
              minWidth: matchTriggerWidth ? 0 : undefined,
              top: position.top,
              left: position.left,
              visibility: position.ready ? "visible" : "hidden",
            }}
            onBlur={(e) => {
              if (
                e.relatedTarget &&
                !e.currentTarget.contains(e.relatedTarget) &&
                e.relatedTarget !== button.current
              )
                close();
            }}
            onKeyDown={(e) => {
              const entries = Array.from(
                panel.current?.querySelectorAll<HTMLButtonElement>(
                  searchable
                    ? '[role^="menuitem"]:not(:disabled):not(.popup-secondary-action)'
                    : '[role^="menuitem"]:not(:disabled)',
                ) || [],
              );
              const index = entries.indexOf(
                document.activeElement as HTMLButtonElement,
              );
              const inSearch = e.target === searchInput.current;
              if (searchable && !e.metaKey && !e.ctrlKey && !e.altKey) {
                if (
                  !inSearch &&
                  (e.key.length === 1 || e.key === "Backspace")
                ) {
                  e.preventDefault();
                  setQuery((value) =>
                    e.key === "Backspace" ? value.slice(0, -1) : value + e.key,
                  );
                  searchInput.current?.focus();
                  return;
                }
                if (inSearch && e.key === "Enter") {
                  e.preventDefault();
                  entries[0]?.click();
                  return;
                }
              }
              if (
                (!inSearch ||
                  !["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                    e.key,
                  )) &&
                [
                  "ArrowDown",
                  "ArrowUp",
                  "ArrowLeft",
                  "ArrowRight",
                  "Home",
                  "End",
                ].includes(e.key)
              ) {
                e.preventDefault();
                const next =
                  e.key === "Home"
                    ? 0
                    : e.key === "End" || (inSearch && e.key === "ArrowUp")
                      ? entries.length - 1
                      : index < 0
                        ? e.key === "ArrowUp" || e.key === "ArrowLeft"
                          ? entries.length - 1
                          : 0
                        : (index +
                            (e.key === "ArrowDown" || e.key === "ArrowRight"
                              ? 1
                              : -1) +
                            entries.length) %
                          entries.length;
                entries[next]?.focus();
              }
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                close(true);
              }
              if (e.key === "Tab") close(true);
            }}
          >
            {searchable && (
              <input
                ref={searchInput}
                className="popup-search"
                aria-label="Search workspaces"
                placeholder="Search workspaces…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            )}
            <div
              className={layout === "tiles" ? "popup-view-tiles" : undefined}
            >
              {query &&
                !items.some((item) =>
                  item.label.toLowerCase().includes(query.toLowerCase()),
                ) && (
                  <p className="popup-section-label" role="status">
                    No matching workspaces
                  </p>
                )}
              {items
                .filter(
                  (item) =>
                    !query ||
                    item.label.toLowerCase().includes(query.toLowerCase()),
                )
                .map((item) => renderItem(item, layout === "tiles"))}
            </div>
            {extraItems.length > 0 && (
              <>
                <div role="separator" className="popup-divider" />
                <div className="popup-section-label">Display</div>
                {extraItems.map((item) => renderItem(item, false))}
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
