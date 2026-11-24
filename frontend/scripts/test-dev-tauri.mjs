import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import http from "node:http";
import test from "node:test";
import { ensureDevServer } from "./dev-tauri.mjs";

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

await test("an unrelated occupied port is reported without stopping its server", async () => {
  const server = http.createServer((_request, response) =>
    response.end("Another app"),
  );
  const port = await listen(server);
  try {
    await assert.rejects(
      ensureDevServer({ host: "127.0.0.1", port }),
      /occupied by another server/,
    );
    assert.equal(
      await (await fetch(`http://127.0.0.1:${port}`)).text(),
      "Another app",
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

await test("an available port starts Vite, and a second invocation reuses it", async () => {
  const reservation = http.createServer();
  const port = await listen(reservation);
  await new Promise((resolve) => reservation.close(resolve));
  const moduleUrl = new URL("./dev-tauri.mjs", import.meta.url).href;
  const child = spawn(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      `import { ensureDevServer } from ${JSON.stringify(moduleUrl)}; await ensureDevServer({host: "127.0.0.1", port: ${port}});`,
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let output = "";
  child.stdout.on("data", (data) => {
    output += data;
  });
  child.stderr.on("data", (data) => {
    output += data;
  });
  const exited = once(child, "exit");
  try {
    let ready = false;
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && child.exitCode === null) {
      try {
        const response = await fetch(
          `http://127.0.0.1:${port}/__altitude_dev_server`,
          { signal: AbortSignal.timeout(500) },
        );
        const info = await response.json();
        ready = response.ok && info.app === "altitude";
        if (ready) break;
      } catch {
        /* Wait for the child to bind its socket. */
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(ready, `Vite did not become ready: ${output}`);
    await ensureDevServer({ host: "127.0.0.1", port });
    assert.equal(
      child.exitCode,
      null,
      "Reusing the server must keep its owner running",
    );
    assert.equal(
      (await fetch(`http://127.0.0.1:${port}/@vite/client`)).status,
      200,
    );
  } finally {
    child.kill("SIGTERM");
    const [code] = await exited;
    assert.equal(code, 0, "The hook must stop its own Vite child cleanly");
  }
});
