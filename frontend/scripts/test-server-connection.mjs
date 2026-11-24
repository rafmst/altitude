import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";

const temporary = await mkdtemp(join(tmpdir(), "altitude-server-"));
try {
  const source = await readFile(
    new URL("../src/api.ts", import.meta.url),
    "utf8",
  );
  const compiled = ts
    .transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    })
    .outputText.replace(
      /import \{ invoke, isTauri \} from "@tauri-apps\/api\/core";/,
      "const isTauri = () => true; const invoke = (...args) => globalThis.testInvoke(...args);",
    )
    .replace("import.meta.env", "({ VITE_API_URL: '/api' })");
  const file = join(temporary, "api.mjs");
  await writeFile(file, compiled);
  globalThis.window = new EventTarget();
  const preferences = new Map();
  globalThis.localStorage = {
    getItem: (key) => preferences.get(key) ?? null,
    setItem: (key, value) => preferences.set(key, value),
    removeItem: (key) => preferences.delete(key),
  };
  let server = "https://one.example/api";
  const calls = [];
  let delayed;
  const success = (value) => ({ status: 200, body: JSON.stringify(value) });
  globalThis.testInvoke = async (command, args) => {
    if (command === "get_server_url") return server;
    if (command === "set_server_url") {
      server = args.url;
      return server;
    }
    assert.equal(command, "api_request");
    calls.push(args);
    if (delayed) return delayed;
    if (args.path === "/auth/login")
      return success({ access_token: "old-server-token" });
    const workspaceId = server.includes("one.example") ? 11 : 22;
    return success({
      user: { id: 1 },
      workspace: { id: workspaceId },
      workspaces: [{ id: workspaceId }],
      lists: [],
      tasks: [],
    });
  };
  const api = await import(file);
  assert.equal(await api.getDesktopServer(), server);
  await api.signIn("test@example.com", "disposable-test-password");
  await api.workspace();
  assert(
    preferences.has("altitude.workspace.https%3A%2F%2Fone.example%2Fapi.1"),
  );
  let resolveOld;
  delayed = new Promise((resolve) => {
    resolveOld = resolve;
  });
  const oldRequest = api.request("/tasks");
  const oldFailure = assert.rejects(oldRequest, /server connection changed/);
  assert.equal(calls.at(-1).access, "old-server-token");
  assert.equal(calls.at(-1).path, "/tasks?workspace_id=11");
  api.resetConnection();
  await api.connectDesktopServer("https://two.example/api");
  resolveOld(success([{ title: "Old server data" }]));
  await oldFailure;
  delayed = null;
  await api.workspace();
  assert.equal(calls.at(-1).access, null);
  assert.equal(calls.at(-1).path, "/workspace");
  assert(
    preferences.has("altitude.workspace.https%3A%2F%2Ftwo.example%2Fapi.1"),
  );

  let resolveRefresh;
  delayed = new Promise((resolve) => {
    resolveRefresh = resolve;
  });
  const refreshing = api.restore();
  const refreshFailure = assert.rejects(
    refreshing,
    /server connection changed/,
  );
  await api.connectDesktopServer("https://three.example/api");
  resolveRefresh(success({ access_token: "stale-refresh-token" }));
  await refreshFailure;
  delayed = null;
  await api.request("/workspace");
  assert.equal(calls.at(-1).access, null);
  assert.equal(calls.at(-1).path, "/workspace");
  console.log(
    "Server switching checks passed: stale requests and refreshes rejected, tokens cleared, workspace preferences isolated.",
  );
} finally {
  await rm(temporary, { recursive: true, force: true });
}
