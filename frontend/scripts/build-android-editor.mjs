import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { build } from "vite";

const outputDir = process.argv[2];
if (!outputDir) throw new Error("Provide the Android asset output directory.");

const result = await build({
  configFile: false,
  publicDir: false,
  plugins: [react()],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    target: "chrome100",
    lib: {
      entry: resolve("src/androidDescriptionEditor.tsx"),
      name: "AltitudeDescriptionEditor",
      formats: ["iife"],
    },
    write: false,
  },
});

const output = (Array.isArray(result) ? result : [result]).flatMap(
  (build) => build.output,
);
const script = output.find((item) => item.type === "chunk" && item.isEntry);
const style = output.find(
  (item) => item.type === "asset" && item.fileName.endsWith(".css"),
);
if (!script || !style)
  throw new Error("The editor build did not emit JavaScript and CSS.");

// Encode the bundle so HTML script parsing cannot reinterpret tokens in dependency strings.
const hash = (source) => createHash("sha256").update(source).digest("base64");
const encodedScript = Buffer.from(script.code).toString("base64");
const bootstrap = `const script = document.createElement("script");
script.textContent = new TextDecoder().decode(Uint8Array.from(atob("${encodedScript}"), byte => byte.charCodeAt(0)));
document.head.append(script);`;
await mkdir(outputDir, { recursive: true });
await writeFile(
  resolve(outputDir, "description-editor.html"),
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash(bootstrap)}' 'sha256-${hash(script.code)}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<style>${style.source}</style>
</head>
<body>
<div id="embedded-description"></div>
<script>${bootstrap}</script>
</body>
</html>`,
);
