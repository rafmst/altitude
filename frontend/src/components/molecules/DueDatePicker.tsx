import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, X, ArrowRight } from "../atoms/AppIcons";
import { Button } from "../atoms/Button";
import { dateKey, parseDate, shiftMonth, monthDays } from "../../lib/calendar";

export function DueDatePicker({
  value,
  label,
  onChange,
  onError,
}: {
  value: string | null;
  label: string;
  onChange: (value: string | null) => Promise<void>;
  onError: (error: unknown) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const restoreFocus = useRef(false);
  const [month, setMonth] = useState(
    () => parseDate(value || "") || new Date(),
  );
  const [focused, setFocused] = useState(() =>
    dateKey(parseDate(value || "") || new Date()),
  );
  const [text, setText] = useState(value || "");
  const [error, setError] = useState("");
  const [position, setPosition] = useState({ left: 0, top: 0, ready: false });
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const calendarGrid = useRef<HTMLDivElement>(null);
  const id = useId();
  function close(restore = true) {
    restoreFocus.current = restore;
    setOpen(false);
  }
  useLayoutEffect(() => {
    if (!open && !busy && restoreFocus.current) {
      restoreFocus.current = false;
      trigger.current?.focus();
    }
  }, [open, busy]);
  function show() {
    const selected = parseDate(value || "") || new Date();
    setMonth(selected);
    setFocused(dateKey(selected));
    setText(value || "");
    setError("");
    setPosition((current) => ({ ...current, ready: false }));
    setOpen(true);
  }
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const anchor = trigger.current?.getBoundingClientRect();
      const popup = panel.current?.getBoundingClientRect();
      if (!anchor || !popup) return;
      setPosition({
        left: Math.max(
          8,
          Math.min(anchor.left, window.innerWidth - popup.width - 8),
        ),
        top: Math.max(
          8,
          anchor.bottom + 6 + popup.height <= window.innerHeight - 8
            ? anchor.bottom + 6
            : anchor.top - popup.height - 6,
        ),
        ready: true,
      });
    };
    update();
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !panel.current?.contains(event.target) &&
        !trigger.current?.contains(event.target)
      )
        close(false);
    };
    const observer = new ResizeObserver(update);
    if (panel.current) observer.observe(panel.current);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);
  useLayoutEffect(() => {
    if (open && position.ready)
      calendarGrid.current
        ?.querySelector<HTMLButtonElement>(`[data-date="${focused}"]`)
        ?.focus();
  }, [open, position.ready, focused]);
  async function change(next: string | null) {
    if (pending.current) return;
    if (next === value) {
      close();
      return;
    }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await onChange(next);
      close();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not save date.");
      onError(error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  function navigate(date: Date) {
    if (date.getFullYear() < 1000 || date.getFullYear() > 9999) return;
    setMonth(date);
    setFocused(dateKey(date));
  }
  const selected = parseDate(value || "");
  const today = dateKey(new Date());
  return (
    <div className="due">
      <button
        ref={trigger}
        type="button"
        className="due-date-control"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={busy}
        onClick={() => (open ? close() : show())}
      >
        <Calendar size={14} />
        {selected && (
          <span>
            {selected.toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              ...(selected.getFullYear() !== new Date().getFullYear()
                ? { year: "numeric" }
                : {}),
            })}
          </span>
        )}
      </button>
      {value && (
        <button
          type="button"
          className="clear-due-date icon-button"
          aria-label={`Clear ${label.toLowerCase()}`}
          disabled={busy}
          onClick={() => {
            void change(null);
          }}
        >
          <X size={11} />
        </button>
      )}
      {open &&
        createPortal(
          <div
            ref={panel}
            id={id}
            role="dialog"
            aria-label="Choose due date"
            className={
              "popup-menu calendar-popup" +
              (position.ready ? " popup-menu-ready" : "")
            }
            style={{
              left: position.left,
              top: position.top,
              visibility: position.ready ? "visible" : "hidden",
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                close();
              }
              if (event.key === "Tab") {
                const controls = Array.from(
                  panel.current?.querySelectorAll<HTMLElement>(
                    'button:not(:disabled):not([tabindex="-1"]), input:not(:disabled)',
                  ) || [],
                );
                const first = controls[0],
                  last = controls[controls.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                  event.preventDefault();
                  last?.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                  event.preventDefault();
                  first?.focus();
                }
              }
            }}
          >
            <div className="calendar-heading">
              <button
                type="button"
                className="icon-button"
                aria-label="Previous month"
                disabled={
                  busy ||
                  (month.getFullYear() === 1000 && month.getMonth() === 0)
                }
                onClick={() => navigate(shiftMonth(month, -1))}
              >
                <ArrowRight size={15} className="calendar-previous" />
              </button>
              <strong aria-live="polite">
                {month.toLocaleDateString(undefined, {
                  month: "long",
                  year: "numeric",
                })}
              </strong>
              <button
                type="button"
                className="icon-button"
                aria-label="Next month"
                disabled={
                  busy ||
                  (month.getFullYear() === 9999 && month.getMonth() === 11)
                }
                onClick={() => navigate(shiftMonth(month, 1))}
              >
                <ArrowRight size={15} />
              </button>
            </div>
            <div className="calendar-weekdays" aria-hidden="true">
              {Array.from({ length: 7 }, (_, index) => (
                <span key={index}>
                  {new Date(2024, 0, 1 + index).toLocaleDateString(undefined, {
                    weekday: "narrow",
                  })}
                </span>
              ))}
            </div>
            <div
              className="calendar-grid"
              ref={calendarGrid}
              role="grid"
              aria-label={month.toLocaleDateString(undefined, {
                month: "long",
                year: "numeric",
              })}
            >
              {monthDays(month)
                .reduce<Date[][]>((rows, day, index) => {
                  if (index % 7 === 0) rows.push([]);
                  rows[rows.length - 1].push(day);
                  return rows;
                }, [])
                .map((week, index) => (
                  <div role="row" key={index}>
                    {week.map((day) => {
                      const key = dateKey(day);
                      return (
                        <div
                          role="gridcell"
                          aria-selected={key === value}
                          key={key}
                        >
                          <button
                            type="button"
                            data-date={key}
                            tabIndex={key === focused ? 0 : -1}
                            disabled={
                              busy ||
                              day.getFullYear() < 1000 ||
                              day.getFullYear() > 9999
                            }
                            aria-label={day.toLocaleDateString(undefined, {
                              weekday: "long",
                              month: "long",
                              day: "numeric",
                              year: "numeric",
                            })}
                            aria-current={key === today ? "date" : undefined}
                            className={
                              "calendar-day" +
                              (day.getMonth() !== month.getMonth()
                                ? " calendar-day-outside"
                                : "") +
                              (key === value ? " calendar-day-selected" : "")
                            }
                            onClick={() => {
                              void change(key);
                            }}
                            onKeyDown={(event) => {
                              const next = new Date(day);
                              let handled = true;
                              if (event.key === "ArrowLeft")
                                next.setDate(next.getDate() - 1);
                              else if (event.key === "ArrowRight")
                                next.setDate(next.getDate() + 1);
                              else if (event.key === "ArrowUp")
                                next.setDate(next.getDate() - 7);
                              else if (event.key === "ArrowDown")
                                next.setDate(next.getDate() + 7);
                              else if (event.key === "Home")
                                next.setDate(
                                  next.getDate() - ((next.getDay() + 6) % 7),
                                );
                              else if (event.key === "End")
                                next.setDate(
                                  next.getDate() +
                                    6 -
                                    ((next.getDay() + 6) % 7),
                                );
                              else if (event.key === "PageUp") {
                                event.preventDefault();
                                navigate(shiftMonth(day, -1));
                                return;
                              } else if (event.key === "PageDown") {
                                event.preventDefault();
                                navigate(shiftMonth(day, 1));
                                return;
                              } else handled = false;
                              if (handled) {
                                event.preventDefault();
                                navigate(next);
                              }
                            }}
                          >
                            {day.getDate()}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))}
            </div>
            <div className="calendar-quick-actions">
              <Button
                size="small"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  void change(today);
                }}
              >
                Today
              </Button>
              <Button
                size="small"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  const next = new Date();
                  next.setDate(next.getDate() + 1);
                  void change(dateKey(next));
                }}
              >
                Tomorrow
              </Button>
              <Button
                size="small"
                variant="ghost"
                disabled={busy || !value}
                onClick={() => {
                  void change(null);
                }}
              >
                Clear
              </Button>
            </div>
            <form
              className="calendar-entry"
              onSubmit={(event) => {
                event.preventDefault();
                const date = parseDate(text.trim());
                if (!date) {
                  setError("Enter a valid date as YYYY-MM-DD.");
                  return;
                }
                void change(dateKey(date));
              }}
            >
              <label className="calendar-entry-label">
                Date
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="YYYY-MM-DD"
                  maxLength={10}
                  value={text}
                  disabled={busy}
                  onChange={(event) => {
                    setText(event.target.value);
                    setError("");
                  }}
                />
              </label>
              <Button type="submit" size="small" disabled={busy}>
                {busy ? "Saving…" : "Set date"}
              </Button>
            </form>
            {error && (
              <p className="calendar-error" role="alert">
                {error}
              </p>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
