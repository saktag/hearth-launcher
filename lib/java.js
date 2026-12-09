// Downloads the exact Java runtime Mojang ships for each Minecraft version:
// Java 8 for old versions, 16/17 for 1.17–1.20.4, 21 for 1.20.5–1.21.x and 25 for 26.x.
const fs = require("fs");
const path = require("path");
const { fetchJson, download, eachLimit } = require("./net");

const RUNTIME_INDEX =
  "https://piston-meta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json";

function platformKeys() {
  const { platform, arch } = process;
  if (platform === "win32") return [arch === "arm64" ? "windows-arm64" : arch === "ia32" ? "windows-x86" : "windows-x64", "windows-x64"];
  // Apple Silicon has no Java 8 build from Mojang; fall back to the Intel one (runs under Rosetta).
  if (platform === "darwin") return arch === "arm64" ? ["mac-os-arm64", "mac-os"] : ["mac-os"];
  if (platform === "linux") return arch === "ia32" ? ["linux-i386"] : arch === "x64" ? ["linux"] : [];
  return [];
}

function javaBinary(dir) {
  if (process.platform === "win32") return path.join(dir, "bin", "javaw.exe");
  if (process.platform === "darwin") return path.join(dir, "jre.bundle", "Contents", "Home", "bin", "java");
  return path.join(dir, "bin", "java");
}

/**
 * Returns a path to a java executable for `requirement` ({ component, majorVersion }),
 * downloading it into `runtimesDir` the first time. Returns null if Mojang has no build for
 * this computer, so the caller can fall back to a system Java.
 */
async function ensureJava(runtimesDir, requirement, onProgress = () => {}) {
  const component = requirement?.component || "jre-legacy";
  const index = await fetchJson(RUNTIME_INDEX, path.join(runtimesDir, "all.json"));

  let platform = null;
  let release = null;
  for (const key of platformKeys()) {
    release = index[key]?.[component]?.[0];
    if (release) { platform = key; break; }
  }
  if (!release) return null;

  const dir = path.join(runtimesDir, component, platform);
  const marker = path.join(dir, ".installed");
  const exe = javaBinary(dir);
  if (fs.existsSync(marker) && fs.readFileSync(marker, "utf8") === release.version.name && fs.existsSync(exe)) {
    return exe;
  }

  const { files } = await fetchJson(release.manifest.url);
  const entries = Object.entries(files);
  const toDownload = entries.filter(([, f]) => f.type === "file");
  let done = 0;
  onProgress({ label: `Downloading Java ${requirement.majorVersion ?? ""}`.trim(), done, total: toDownload.length });

  for (const [rel, f] of entries) if (f.type === "directory") fs.mkdirSync(path.join(dir, rel), { recursive: true });

  await eachLimit(toDownload, 8, async ([rel, f]) => {
    const dest = path.join(dir, rel);
    await download(f.downloads.raw.url, dest, f.downloads.raw.sha1);
    if (f.executable && process.platform !== "win32") fs.chmodSync(dest, 0o755);
    onProgress({ label: `Downloading Java ${requirement.majorVersion ?? ""}`.trim(), done: ++done, total: toDownload.length });
  });

  if (process.platform !== "win32") {
    for (const [rel, f] of entries) {
      if (f.type !== "link") continue;
      const link = path.join(dir, rel);
      try { fs.rmSync(link, { force: true }); fs.symlinkSync(f.target, link); } catch { /* non-critical */ }
    }
  }

  fs.writeFileSync(marker, release.version.name);
  return exe;
}

module.exports = { ensureJava };
