import assert from "node:assert/strict";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [tag, repository, directory] = process.argv.slice(2);
assert.match(tag, /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
assert.match(repository, /^[\w.-]+\/[\w.-]+$/);
assert.ok(directory, "Specify the directory containing the signed bundles");

const bundleByPlatform = {
  "linux-x86_64": "Altitude-linux-x86_64.AppImage",
  "darwin-aarch64": "Altitude-macos-universal.app.tar.gz",
  "darwin-x86_64": "Altitude-macos-universal.app.tar.gz",
};

const platforms = Object.fromEntries(
  Object.entries(bundleByPlatform).map(([platform, bundle]) => {
    assert.ok(statSync(join(directory, bundle)).size > 0, `Empty bundle: ${bundle}`);
    const signature = readFileSync(join(directory, `${bundle}.sig`), "utf8").trim();
    assert.ok(signature, `Empty signature: ${bundle}.sig`);
    const url = `https://github.com/${repository}/releases/download/${tag}/${bundle}`;
    return [platform, { signature, url }];
  }),
);

writeFileSync(
  join(directory, "latest.json"),
  JSON.stringify({ version: tag.slice(1), platforms }, null, 2) + "\n",
);
