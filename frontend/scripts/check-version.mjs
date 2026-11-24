import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const { version } = JSON.parse(read("../package.json"));
const tauri = JSON.parse(read("../src-tauri/tauri.conf.json"));
const cargoVersion = read("../src-tauri/Cargo.toml")
  .match(/\[package\][\s\S]*?^version = "([^"]+)"/m)?.[1];
assert.match(version, /^\d+\.\d+\.\d+$/, "Use major.minor.patch for app versions");
assert.equal(tauri.version, version, "Keep the Tauri and package.json versions in sync");
assert.equal(cargoVersion, version, "Keep the Cargo and package.json versions in sync");
console.log(`Altitude version ${version}`);
