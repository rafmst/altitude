import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const branding = path.join(root, "branding/altitude-v2");
const document = path.join(branding, "Altitude.icon");
const native = path.join(root, "src-tauri/icons-altitude");
const run = (command, args) =>
  execFileSync(command, args, { stdio: "inherit", cwd: root });
if (process.platform !== "darwin")
  throw new Error(
    "Regenerating icons requires macOS, Xcode Icon Composer, and ImageMagick. Committed exports remain usable on other platforms.",
  );
const developer = execFileSync("xcode-select", ["-p"], {
  encoding: "utf8",
}).trim();
const ictool = path.join(
  developer,
  "../Applications/Icon Composer.app/Contents/Executables/ictool",
);
const temporary = await mkdtemp(path.join(tmpdir(), "altitude-icons-"));
try {
  const logo = await readFile(path.join(branding, "logo.svg"), "utf8");
  await cp(
    path.join(branding, "logo.svg"),
    path.join(root, "public/altitude.svg"),
  );
  await cp(
    path.join(branding, "logo.svg"),
    path.join(root, "public/altitude-rounded.svg"),
  );
  await writeFile(
    path.join(document, "Assets/logo.svg"),
    logo.replace(
      'width="256" height="256" viewBox="0 0 256 256"',
      'width="1024" height="1024" viewBox="-32 -32 320 320"',
    ),
  );
  const appleMetadataPath = path.join(document, "icon.json");
  const appleMetadata = JSON.parse(await readFile(appleMetadataPath, "utf8"));
  for (const platform of ["macOS", "iOS"]) {
    appleMetadata.fill = {
      "automatic-gradient":
        platform === "macOS"
          ? "extended-srgb:0.09000,0.09800,0.12200,1.00000"
          : "extended-srgb:1.00000,1.00000,1.00000,1.00000",
    };
    await writeFile(appleMetadataPath, JSON.stringify(appleMetadata, null, 2));
    run(ictool, [
      document,
      "--export-image",
      "--output-file",
      path.join(temporary, `${platform}.png`),
      "--platform",
      platform,
      "--rendition",
      "Default",
      "--width",
      "1024",
      "--height",
      "1024",
      "--scale",
      "1",
    ]);
  }
  appleMetadata.fill = {
    "automatic-gradient": "extended-srgb:0.09000,0.09800,0.12200,1.00000",
  };
  await writeFile(appleMetadataPath, JSON.stringify(appleMetadata, null, 2));
  // Apple masks the rendered icon. iOS legacy catalogs require opaque square artwork.
  const ios = path.join(temporary, "ios-square.png");
  run("magick", [
    path.join(temporary, "iOS.png"),
    "-background",
    "#FFFFFF",
    "-alpha",
    "remove",
    "-alpha",
    "off",
    "-depth",
    "8",
    "-strip",
    ios,
  ]);
  const foreground = path.join(temporary, "foreground.png");
  // Render colour regions and the compound silhouette independently. This
  // avoids ImageMagick's incomplete SVG clipPath support on macOS.
  const silhouette = /<clipPath[^>]*><path[^>]* d="([^"]+)"/.exec(logo)?.[1];
  if (!silhouette)
    throw new Error("The Loop logo must define its compound silhouette.");
  const maskSvg = path.join(temporary, "silhouette.svg");
  const mask = path.join(temporary, "silhouette.png");
  await writeFile(
    maskSvg,
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><path fill="white" fill-rule="evenodd" d="${silhouette}"/></svg>`,
  );
  run("magick", ["-background", "none", "-density", "384", maskSvg, mask]);
  const draw = ["-size", "1024x1024", "xc:none", "-stroke", "none"];
  let regions = 0;
  for (const match of logo.matchAll(/<path\b[^>]*>/g)) {
    const data = /\bd="([^"]+)"/.exec(match[0])?.[1];
    const color = /\bfill="(#[0-9A-Fa-f]{6})"/.exec(match[0])?.[1];
    if (!color) continue;
    if (!data) throw new Error("Logo colour regions must declare geometry.");
    draw.push(
      "-fill",
      color,
      "-stroke",
      color,
      "-strokewidth",
      "0.5",
      "-draw",
      `scale 4,4 path '${data}'`,
    );
    regions++;
  }
  if (regions !== 6) throw new Error("Expected six logo colour regions.");
  run("magick", [
    ...draw,
    mask,
    "-alpha",
    "on",
    "-compose",
    "DstIn",
    "-composite",
    foreground,
  ]);

  run("magick", [
    foreground,
    "-resize",
    "256x256",
    "-depth",
    "8",
    "-strip",
    path.join(branding, "logo.png"),
  ]);
  await cp(
    path.join(branding, "logo.svg"),
    path.join(root, "public/altitude.svg"),
  );
  const background = path.join(temporary, "background.png");
  run("magick", ["-size", "1024x1024", "xc:#17191F", background]);
  const monochrome = path.join(temporary, "monochrome.png");
  run("magick", [
    foreground,
    "-channel",
    "RGB",
    "-evaluate",
    "set",
    "100%",
    "+channel",
    monochrome,
  ]);
  const manifest = path.join(temporary, "icons.json");
  await writeFile(
    manifest,
    JSON.stringify({
      default: path.join(temporary, "macOS.png"),
      bg_color: "#17191F",
      android_bg: background,
      android_fg: foreground,
      android_fg_scale: 85,
      android_monochrome: monochrome,
    }),
  );
  run(process.execPath, [
    path.join(root, "node_modules/@tauri-apps/cli/tauri.js"),
    "icon",
    manifest,
    "--output",
    native,
  ]);

  // Tauri's android_fg_scale affects legacy icons, not adaptive layers.
  // Inset the adaptive artwork itself into the central 66 dp safe circle.
  for (const [density, size] of Object.entries({ mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 })) {
    for (const name of ["ic_launcher_foreground.png", "ic_launcher_monochrome.png"]) {
      const layer = path.join(native, "android", `mipmap-${density}`, name);
      run("magick", [layer, "-resize", "54%", "-gravity", "center", "-background", "none", "-extent", `${size}x${size}`, layer]);
    }
  }

  const resize = (input, size, output) =>
    run("magick", [
      input,
      "-resize",
      `${size}x${size}`,
      "-depth",
      "8",
      "-strip",
      output,
    ]);
  const web = path.join(root, "public/icons");
  await mkdir(web, { recursive: true });
  for (const size of [192, 256, 512])
    resize(
      path.join(temporary, "macOS.png"),
      size,
      path.join(web, `altitude-${size}.png`),
    );
  resize(
    path.join(temporary, "macOS.png"),
    32,
    path.join(web, "favicon-32.png"),
  );
  run("magick", [
    path.join(temporary, "macOS.png"),
    "-define",
    "icon:auto-resize=256,128,64,48,32,16",
    path.join(root, "public/favicon.ico"),
  ]);
  resize(ios, 180, path.join(root, "public/apple-touch-icon.png"));
  resize(ios, 512, path.join(web, "altitude-maskable-512.png"));

  // Keep every legacy iPhone/iPad size opaque and sourced from the current document.
  const iosFolder = path.join(native, "ios");
  const catalogFile = path.join(branding, "ios/tauri/Contents.json");
  const catalog = JSON.parse(await readFile(catalogFile, "utf8"));
  await cp(catalogFile, path.join(iosFolder, "Contents.json"));
  for (const item of catalog.images) {
    if (!item.filename) continue;
    const size = Math.round(
      Number(item.size.split("x")[0]) * Number(item.scale.replace("x", "")),
    );
    resize(ios, size, path.join(iosFolder, item.filename));
  }
  await cp(iosFolder, path.join(branding, "ios/tauri"), { recursive: true });
  await mkdir(path.join(branding, "macos"), { recursive: true });
  await cp(
    ios,
    path.join(branding, "ios/AppIcon.appiconset/altitude-1024.png"),
  );
  const themed = path.join(native, "android/mipmap-anydpi-v33");
  await mkdir(themed, { recursive: true });
  await mkdir(path.join(native, "android/values"), { recursive: true });
  await mkdir(path.join(native, "android/mipmap-anydpi-v26"), {
    recursive: true,
  });
  const adaptive =
    '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n  <background android:drawable="@mipmap/ic_launcher_background"/>\n  <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n  <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>\n</adaptive-icon>\n';
  for (const name of ["ic_launcher.xml", "ic_launcher_round.xml"])
    await writeFile(path.join(themed, name), adaptive);
  for (const name of ["ic_launcher.xml", "ic_launcher_round.xml"])
    await writeFile(
      path.join(native, "android/mipmap-anydpi-v26", name),
      adaptive.replace(
        '  <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>\n',
        "",
      ),
    );
  await writeFile(
    path.join(native, "android/values/ic_launcher_background.xml"),
    '<?xml version="1.0" encoding="utf-8"?>\n<resources><color name="ic_launcher_background">#17191F</color></resources>\n',
  );
  await cp(path.join(native, "android"), path.join(branding, "android/res"), {
    recursive: true,
  });
  for (const size of [16, 24, 32, 48, 64, 96, 128, 256, 512, 1024]) {
    const folder = path.join(branding, `linux/hicolor/${size}x${size}/apps`);
    await mkdir(folder, { recursive: true });
    resize(
      path.join(temporary, "macOS.png"),
      size,
      path.join(folder, "altitude.png"),
    );
  }
  // Native macOS uses the layered asset catalog; ICNS remains the fallback.
  const apple = path.join(native, "apple");
  await mkdir(apple, { recursive: true });
  run("xcrun", [
    "actool",
    "--compile",
    apple,
    "--platform",
    "macosx",
    "--minimum-deployment-target",
    "10.13",
    "--app-icon",
    "Altitude",
    "--output-partial-info-plist",
    path.join(temporary, "icon.plist"),
    "--output-format",
    "human-readable-text",
    document,
  ]);
  await cp(path.join(apple, "Altitude.icns"), path.join(native, "icon.icns"));
  await cp(
    path.join(apple, "Altitude.icns"),
    path.join(branding, "macos/altitude.icns"),
  );
  await cp(
    path.join(temporary, "macOS.png"),
    path.join(branding, "rendered-master.png"),
  );
  resize(
    path.join(temporary, "macOS.png"),
    512,
    path.join(branding, "vector-preview.png"),
  );
  await writeFile(
    path.join(branding, "README.txt"),
    "Altitude six-colour a logo.\n\nlogo.svg is the canonical vector. Loop edition: flowing lowercase a with six flat colour regions and an open counter.\nRun npm run icons:generate from frontend to regenerate all platform exports and sync native resources.\nAltitude.icon is the Apple Icon Composer source. rendered-master.png is the macOS launcher render.\n",
  );
  const variants = path.join(branding, "variants");
  const embedded = path.join(root, "src-tauri/icon-variants");
  const previews = path.join(root, "public/icons/options");
  for (const folder of [variants, embedded, previews])
    await mkdir(folder, { recursive: true });
  for (const [id, bg, ink] of [
    ["dark-colour", "#17191F", null],
    ["white-colour", "#FFFFFF", null],
    ["dark-white", "#17191F", "#FFFFFF"],
    ["white-black", "#FFFFFF", "#171717"],
  ]) {
    const mark = path.join(temporary, `${id}-mark.png`);
    const recolour = ink ? ["-fill", ink, "-colorize", "100"] : [];
    run("magick", [foreground, ...recolour, "-resize", "820x820", mark]);
    const output = path.join(variants, `${id}.png`);
    run("magick", [
      "-size",
      "1024x1024",
      "xc:none",
      "-fill",
      bg,
      "-draw",
      "roundrectangle 0,0 1023,1023 224,224",
      mark,
      "-gravity",
      "center",
      "-compose",
      "Over",
      "-composite",
      "-depth",
      "8",
      "-strip",
      output,
    ]);
    await cp(output, path.join(embedded, `${id}.png`));
    resize(output, 256, path.join(previews, `${id}.png`));
  }
  const archive = path.join(temporary, "altitude-icons");
  await mkdir(archive, { recursive: true });
  for (const name of [
    "Altitude.icon",
    "macos",
    "ios",
    "android",
    "linux",
    "logo.svg",
    "logo-black.svg",
    "logo-white.svg",
    "logo-app.svg",
    "logo.png",
    "variants",
  ])
    await cp(path.join(branding, name), path.join(archive, name), {
      recursive: true,
    });
  await cp(
    path.join(branding, "rendered-master.png"),
    path.join(archive, "master.png"),
  );
  await cp(path.join(native, "icon.ico"), path.join(archive, "altitude.ico"));
  await cp(web, path.join(archive, "web/icons"), { recursive: true });
  for (const name of [
    "favicon.ico",
    "apple-touch-icon.png",
    "manifest.webmanifest",
  ])
    await cp(path.join(root, "public", name), path.join(archive, "web", name));
  await writeFile(
    path.join(archive, "README.txt"),
    "Altitude six-colour a icons\n\nAltitude.icon is the editable layered Apple source. logo.svg is the canonical vector; logo-black.svg, logo-white.svg and logo-app.svg provide alternate treatments. Apple exports include the platform icon treatment. macos/ contains the ICNS fallback, ios/ contains opaque legacy catalogs, android/ contains adaptive and themed launchers, linux/ contains hicolor sizes, and web/ contains browser/PWA PNGs. altitude.ico is the Windows icon.\n",
  );
  run("ditto", [
    "-c",
    "-k",
    "--keepParent",
    archive,
    path.join(root, "branding/altitude-icons.zip"),
  ]);
  console.log(
    "Generated current Altitude web, desktop, iOS, Android, and Linux icons.",
  );
} finally {
  await rm(temporary, { recursive: true, force: true });
}
