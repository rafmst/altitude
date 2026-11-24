import { useCallback, useEffect, useRef, useState } from "react";
import type { Task } from "../types";

/** Debounce text edits and serialize writes so older saves cannot overwrite newer edits. */
export function useTaskAutosave(
  task: Task,
  save: (task: Task) => Promise<void>,
) {
  const [draft, setDraft] = useState(task);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const latest = useRef(task);
  const saved = useRef(JSON.stringify(task));
  const saveRef = useRef(save);
  saveRef.current = save;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flight = useRef<Promise<boolean> | null>(null);
  const mounted = useRef(true);
  const paused = useRef(false);
  const clearTimer = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const flush = useCallback(async (): Promise<boolean> => {
    clearTimer();
    if (flight.current) return flight.current;
    if (paused.current) return false;
    const work = async () => {
      try {
        while (
          mounted.current &&
          !paused.current &&
          JSON.stringify(latest.current) !== saved.current
        ) {
          const snapshot = { ...latest.current };
          if (!snapshot.title.trim())
            throw new Error("Enter a task title to save changes.");
          if (mounted.current) {
            setSaving(true);
            setError("");
          }
          await saveRef.current(snapshot);
          saved.current = JSON.stringify(snapshot);
        }
        return true;
      } catch (error) {
        if (mounted.current)
          setError(
            error instanceof Error ? error.message : "Could not save changes.",
          );
        return false;
      } finally {
        if (mounted.current) setSaving(false);
      }
    };
    const pending = work();
    flight.current = pending;
    try {
      return await pending;
    } finally {
      if (flight.current === pending) flight.current = null;
    }
  }, [clearTimer]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimer();
    };
  }, [clearTimer]);
  useEffect(() => {
    if (JSON.stringify(draft) !== saved.current && !paused.current) {
      timer.current = setTimeout(() => {
        void flush();
      }, 450);
    }
    return clearTimer;
  }, [draft, flush, clearTimer]);
  const update = (patch: Partial<Task>) => {
    latest.current = { ...latest.current, ...patch };
    setDraft(latest.current);
    setError("");
  };
  const commitDescription = async (description: string): Promise<boolean> => {
    if (!(await flush())) return false;
    paused.current = true;
    clearTimer();
    const snapshot = { ...latest.current, description };
    setSaving(true);
    setError("");
    const work = (async () => {
      try {
        await saveRef.current(snapshot);
        saved.current = JSON.stringify(snapshot);
        latest.current = { ...latest.current, description };
        if (mounted.current) setDraft(latest.current);
        return true;
      } catch (error) {
        if (mounted.current)
          setError(
            error instanceof Error
              ? error.message
              : "Could not save description.",
          );
        return false;
      }
    })();
    flight.current = work;
    let success = false;
    try {
      success = await work;
    } finally {
      if (flight.current === work) flight.current = null;
      paused.current = false;
      if (mounted.current) setSaving(false);
    }
    if (success && mounted.current) return flush();
    return success;
  };
  const pause = async () => {
    paused.current = true;
    clearTimer();
    await flight.current;
  };
  const resume = () => {
    paused.current = false;
  };
  return {
    draft,
    update,
    flush,
    commitDescription,
    saving,
    error,
    pause,
    resume,
  };
}
