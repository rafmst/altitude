import { execFileSync } from "node:child_process";
import {
  cp,
  mkdir,
  readdir,
  access,
  readFile,
  writeFile,
} from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const native = path.join(root, "src-tauri");
const source = path.join(native, "icons-altitude");
const icons = path.join(native, "icons");
const exists = async (file) =>
  access(file).then(
    () => true,
    () => false,
  );

await mkdir(icons, { recursive: true });
for (const entry of await readdir(source)) {
  await cp(path.join(source, entry), path.join(icons, entry), {
    recursive: true,
  });
}
await cp(
  path.join(root, "branding/altitude-v2/ios/tauri"),
  path.join(icons, "ios"),
  { recursive: true },
);

// Generated native projects are build outputs; keep their resources in sync.
const appleAssets = path.join(
  native,
  "gen/apple/Assets.xcassets/AppIcon.appiconset",
);
if (await exists(appleAssets)) {
  await cp(path.join(icons, "ios"), appleAssets, { recursive: true });
}
// Stage the Icon Composer document and declare it in initialized Xcode projects.
// project.yml remains generated output; this script is the repeatable integration source.
const appleProject = path.join(native, "gen/apple");
const specification = path.join(appleProject, "project.yml");
if (await exists(specification)) {
  await cp(
    path.join(root, "branding/altitude-v2/Altitude.icon"),
    path.join(appleProject, "Altitude.icon"),
    { recursive: true },
  );
  const original = await readFile(specification, "utf8");
  let next = original;
  // Static Rust libraries are linked, never copied as bundle resources.
  next = next.replace(
    /      - path: Externals\n(?!        excludes:)/g,
    '      - path: Externals\n        excludes: ["**/*.a"]\n',
  );
  if (!next.includes("- path: Altitude.icon")) {
    if (!next.includes("      - path: Assets.xcassets"))
      throw new Error(
        "Cannot locate the generated Apple asset resources in project.yml.",
      );
    next = next.replace(
      "      - path: Assets.xcassets",
      "      - path: Altitude.icon\n      - path: Assets.xcassets",
    );
  }
  if (!next.includes("ASSETCATALOG_COMPILER_APPICON_NAME: Altitude")) {
    if (!next.includes("        ENABLE_BITCODE: false"))
      throw new Error(
        "Cannot locate generated Apple build settings in project.yml.",
      );
    next = next.replace(
      "        ENABLE_BITCODE: false",
      "        ENABLE_BITCODE: false\n        ASSETCATALOG_COMPILER_APPICON_NAME: Altitude",
    );
  }
  const projectName = /^name:\s*([\w-]+)\s*$/m.exec(next)?.[1];
  if (!projectName)
    throw new Error("Cannot read the generated Apple project name.");
  const xcodeProject = path.join(
    appleProject,
    `${projectName}.xcodeproj/project.pbxproj`,
  );
  const projectIncludesIcon =
    (await exists(xcodeProject)) &&
    (await readFile(xcodeProject, "utf8")).includes("Altitude.icon");
  if (next !== original) await writeFile(specification, next);
  if (
    process.platform === "darwin" &&
    (next !== original || !projectIncludesIcon)
  ) {
    execFileSync("xcodegen", ["generate", "--spec", specification], {
      cwd: appleProject,
      stdio: "inherit",
    });
  }
}
const androidResources = path.join(native, "gen/android/app/src/main/res");
if (await exists(androidResources)) {
  await cp(path.join(icons, "android"), androidResources, { recursive: true });
}
console.log("Synced Altitude desktop and mobile app icons.");

// The standalone Compose client uses the same launcher exports as Tauri Android.
const composeResources = path.join(root, "../mobile/android/app/src/main/res");
if (await exists(composeResources)) {
  await cp(path.join(icons, "android"), composeResources, { recursive: true });
  await mkdir(path.join(composeResources, "drawable-nodpi"), {
    recursive: true,
  });
  await cp(
    path.join(root, "branding/altitude-v2/logo.png"),
    path.join(composeResources, "drawable-nodpi/altitude_logo.png"),
  );
}
