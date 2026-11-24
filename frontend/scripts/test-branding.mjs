import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { migrateBrandPreferences } from "../src/branding.ts";

function withStorage(storage, check) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: storage,
  });
  try {
    check();
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  }
}
function storage(values) {
  return Object.defineProperties(
    { ...values },
    {
      getItem: {
        value(key) {
          return this[key] ?? null;
        },
      },
      setItem: {
        value(key, value) {
          this[key] = value;
        },
      },
    },
  );
}

test("branding migration preserves preferences and per-account workspace selection", () => {
  const saved = storage({
    "capstone.sidebarWidth": "310",
    "capstone.workspace.7": "12",
    "other.setting": "yes",
  });
  withStorage(saved, () => {
    migrateBrandPreferences();
    migrateBrandPreferences();
  });
  assert.equal(saved["altitude.sidebarWidth"], "310");
  assert.equal(saved["altitude.workspace.7"], "12");
  assert.equal(saved["capstone.workspace.7"], "12");
  assert.equal(saved["altitude.setting"], undefined);
});
test("branding migration never overwrites newer Altitude preferences", () => {
  const saved = storage({
    "capstone.theme": "dark",
    "altitude.theme": "light",
  });
  withStorage(saved, migrateBrandPreferences);
  assert.equal(saved["altitude.theme"], "light");
});
test("branding migration tolerates unavailable browser storage", () => {
  withStorage(
    {
      getItem() {
        throw new Error("blocked");
      },
      "capstone.theme": "dark",
    },
    () => assert.doesNotThrow(migrateBrandPreferences),
  );
});
test("published Loop logo retains six colours and a compound silhouette", () => {
  const source = readFileSync(
    new URL("../branding/altitude-v2/logo.svg", import.meta.url),
    "utf8",
  );
  const published = readFileSync(
    new URL("../public/altitude.svg", import.meta.url),
    "utf8",
  );
  assert.equal(published, source);
  for (const color of [
    "#FA802E",
    "#ECAA00",
    "#82B320",
    "#0071CB",
    "#B600DA",
    "#E6405C",
  ])
    assert.ok(source.includes(color));
  assert.ok(source.includes('fill-rule="evenodd"'));
  assert.ok(source.includes('clip-path="url(#a)"'));
});
