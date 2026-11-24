import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
const environment = (
  globalThis as unknown as {
    process: { env: Record<string, string | undefined> };
  }
).process.env;
const devHost = environment.TAURI_DEV_HOST;
const projectId = [...new URL(".", import.meta.url).pathname]
  .reduce(
    (hash, character) =>
      Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0,
    2166136261,
  )
  .toString(16);

export default defineConfig({
  plugins: [
    react(),
    {
      name: "altitude-dev-server-identity",
      configureServer(server) {
        server.middlewares.use(
          "/__altitude_dev_server",
          (_request, response) => {
            response.setHeader("Content-Type", "application/json");
            response.setHeader("Cache-Control", "no-store");
            const hmr = server.config.server.hmr;
            response.end(
              JSON.stringify({
                app: "altitude",
                projectId,
                hmrHost: typeof hmr === "object" ? hmr.host : undefined,
              }),
            );
          },
        );
      },
    },
  ],
  server: {
    host: devHost || "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: environment.API_PROXY_TARGET || "http://127.0.0.1:8080",
      },
    },
  },
});
