import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";

const temporary = await mkdtemp(join(tmpdir(), "altitude-completion-"));
const originalSetTimeout = globalThis.setTimeout;
const originalClearTimeout = globalThis.clearTimeout;
try {
  const source = await readFile(
    new URL("../src/lib/completionFeedback.ts", import.meta.url),
    "utf8",
  );
  const file = join(temporary, "feedback.mjs");
  await writeFile(
    file,
    ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
  );
  const { waitForCompletionFeedback, completionFeedbackDuration } =
    await import(file);
  let callback;
  let cleared = false;
  globalThis.setTimeout = (handler, duration) => {
    assert.equal(duration, 650);
    callback = handler;
    return 1;
  };
  globalThis.clearTimeout = (timer) => {
    assert.equal(timer, 1);
    cleared = true;
  };
  assert.equal(completionFeedbackDuration, 650);
  const controller = new AbortController();
  let resolved = false;
  const success = waitForCompletionFeedback(controller.signal).then((value) => {
    resolved = true;
    return value;
  });
  await Promise.resolve();
  assert.equal(
    resolved,
    false,
    "A completion must wait for the feedback interval",
  );
  callback();
  assert.equal(await success, true);
  controller.abort();
  assert.equal(
    cleared,
    false,
    "The completed timer must remove its abort listener",
  );

  const cancelled = new AbortController();
  const pending = waitForCompletionFeedback(cancelled.signal);
  cancelled.abort();
  assert.equal(
    await pending,
    false,
    "Leaving the row cancels the deferred save",
  );
  assert.equal(cleared, true);
  callback = null;
  assert.equal(await waitForCompletionFeedback(cancelled.signal), false);
  assert.equal(
    callback,
    null,
    "An already cancelled action must not schedule a save",
  );
  console.log(
    "PASS: completion feedback delay, cancellation, and timer cleanup.",
  );
} finally {
  globalThis.setTimeout = originalSetTimeout;
  globalThis.clearTimeout = originalClearTimeout;
  await rm(temporary, { recursive: true, force: true });
}
