import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const { version } = JSON.parse(read("../package.json"));
const tauri = JSON.parse(read("../src-tauri/tauri.conf.json"));
const cargoVersion = read("../src-tauri/Cargo.toml")
  .match(/\[package\][\s\S]*?^version = "([^"]+)"/m)?.[1];
assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/, "Use major.minor.patch for app versions");
assert.equal(tauri.version, version, "Keep the Tauri and package.json versions in sync");
assert.equal(cargoVersion, version, "Keep the Cargo and package.json versions in sync");
const [tag] = process.argv.slice(2);
if (tag !== undefined) {
  assert.equal(tag, `v${version}`, "The Git release tag must match the app version");
}
console.log(`Altitude version ${version}`);
