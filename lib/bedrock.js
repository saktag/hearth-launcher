// Minecraft: Bedrock Edition — find the installed game, launch it, and manage its worlds and add-ons.
// Hearth never downloads Bedrock: the player installs it from the Microsoft Store (Windows)
// or plays it through mcpelauncher (Linux), and Hearth works with what is already there.
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFile, spawn } = require("child_process");
const AdmZip = require("adm-zip");

// ---- Where Bedrock keeps its data ------------------------------------------------

/** Every com.mojang folder that exists on this computer, newest layout first. */
function candidates() {
  const found = [];
  const add = (dir, label, shared = false) => { if (fs.existsSync(dir)) found.push({ dir, label, shared }); };

  if (process.platform === "win32") {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    // Bedrock 1.21.120 and newer (late 2025): %APPDATA%\Minecraft Bedrock\Users\<user or Shared>\games\com.mojang
    for (const edition of ["Minecraft Bedrock", "Minecraft Bedrock Preview"]) {
      const users = path.join(appData, edition, "Users");
      if (!fs.existsSync(users)) continue;
      for (const user of fs.readdirSync(users)) {
        const shared = user.toLowerCase() === "shared";
        add(path.join(users, user, "games", "com.mojang"), `${edition}${shared ? " (shared)" : ""}`, shared);
      }
    }
    // Older Microsoft Store versions.
    add(path.join(local, "Packages", "Microsoft.MinecraftUWP_8wekyb3d8bbwe", "LocalState", "games", "com.mojang"), "Minecraft (older Store version)");
    add(path.join(local, "Packages", "Microsoft.MinecraftWindowsBeta_8wekyb3d8bbwe", "LocalState", "games", "com.mojang"), "Minecraft Preview (older Store version)");
  } else if (process.platform === "linux") {
    const home = os.homedir();
    add(path.join(home, ".local", "share", "mcpelauncher", "games", "com.mojang"), "mcpelauncher");
    add(path.join(home, ".var", "app", "io.mrarm.mcpelauncher", "data", "mcpelauncher", "games", "com.mojang"), "mcpelauncher (Flatpak)");
  }
  return found;
}

/**
 * The folders Hearth works with. worldRoots: every folder that can hold worlds.
 * packRoot: where new add-ons are installed (the shared folder when there is one).
 */
function locate(customDir) {
  if (customDir) {
    if (!fs.existsSync(customDir)) return { found: false, customMissing: true, worldRoots: [], packRoots: [], packRoot: null };
    return { found: true, label: "Chosen folder", worldRoots: [customDir], packRoots: [customDir], packRoot: customDir };
  }
  const list = candidates();
  if (!list.length) return { found: false, worldRoots: [], packRoots: [], packRoot: null };
  const shared = list.find(c => c.shared);
  const main = list.find(c => !c.shared) || list[0];
  return {
    found: true,
    label: main.label,
    worldRoots: list.map(c => c.dir),
    packRoots: list.map(c => c.dir),
    packRoot: (shared || main).dir
  };
}

// ---- Is the game installed / running, and launching it ----------------------------

const run = (cmd, args) => new Promise(resolve => execFile(cmd, args, { windowsHide: true }, (err, stdout) => resolve(err ? null : String(stdout))));

async function which(cmd) {
  return (await run("sh", ["-c", `command -v ${cmd}`]))?.trim() || null;
}

/** How Bedrock can be started here: { kind, how } or null. */
async function findLauncher() {
  if (process.platform === "win32") {
    // The Store/Xbox app registers the minecraft:// link; that's the official way to start it.
    const reg = await run("reg", ["query", "HKCR\\minecraft"]);
    return reg ? { kind: "uri", how: "minecraft://" } : null;
  }
  if (process.platform === "linux") {
    for (const cmd of ["mcpelauncher-ui-qt", "mcpelauncher-client"]) {
      const bin = await which(cmd);
      if (bin) return { kind: "exec", how: bin, args: [] };
    }
    const flatpak = await run("flatpak", ["info", "io.mrarm.mcpelauncher"]);
    if (flatpak) return { kind: "exec", how: "flatpak", args: ["run", "io.mrarm.mcpelauncher"] };
  }
  return null;
}

async function isRunning() {
  if (process.platform === "win32") {
    const out = await run("tasklist", ["/FI", "IMAGENAME eq Minecraft.Windows.exe", "/NH"]);
    return Boolean(out && /Minecraft\.Windows\.exe/i.test(out));
  }
  if (process.platform === "linux") return Boolean((await run("pgrep", ["-f", "mcpelauncher-client"]))?.trim());
  return false;
}

/** Starts Bedrock. openExternal is Electron's shell.openExternal (for minecraft://). */
async function launch(openExternal) {
  const launcher = await findLauncher();
  if (!launcher) {
    throw new Error(process.platform === "win32"
      ? "Minecraft for Windows (Bedrock) isn't installed. Get it from the Microsoft Store or the Xbox app, then try again."
      : process.platform === "linux"
        ? "Bedrock needs mcpelauncher on Linux, and it isn't installed. Install it from mcpelauncher.readthedocs.io, then try again."
        : "Bedrock can't be launched on this system.");
  }
  if (launcher.kind === "uri") return openExternal(launcher.how);
  const child = spawn(launcher.how, launcher.args, { detached: true, stdio: "ignore" });
  child.unref();
}

// ---- Worlds ------------------------------------------------------------------------

function folderSize(dir) {
  let total = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    try { total += e.isDirectory() ? folderSize(full) : fs.statSync(full).size; } catch { /* skip */ }
  }
  return total;
}

function listWorlds(worldRoots) {
  const worlds = [];
  for (const root of worldRoots) {
    const dir = path.join(root, "minecraftWorlds");
    if (!fs.existsSync(dir)) continue;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const worldDir = path.join(dir, e.name);
      if (!e.isDirectory() || !fs.existsSync(path.join(worldDir, "level.dat"))) continue;
      let name = e.name;
      try { name = fs.readFileSync(path.join(worldDir, "levelname.txt"), "utf8").trim() || e.name; } catch { /* keep folder name */ }
      let icon = null;
      const iconFile = path.join(worldDir, "world_icon.jpeg");
      try { if (fs.statSync(iconFile).size < 400 * 1024) icon = `data:image/jpeg;base64,${fs.readFileSync(iconFile).toString("base64")}`; } catch { /* no icon */ }
      worlds.push({ dir: worldDir, folder: e.name, name, icon, size: folderSize(worldDir), modified: fs.statSync(path.join(worldDir, "level.dat")).mtimeMs });
    }
  }
  return worlds.sort((a, b) => b.modified - a.modified);
}

/** Makes sure dir is a world inside one of the known roots (never trust a path from the UI). */
function checkWorld(worldRoots, dir) {
  const resolved = path.resolve(dir);
  const ok = worldRoots.some(root => path.dirname(resolved) === path.resolve(root, "minecraftWorlds"));
  if (!ok || !fs.existsSync(path.join(resolved, "level.dat"))) throw new Error("That world wasn't found.");
  return resolved;
}

/** Extracts entries of zip under prefix into dest, refusing paths that escape dest. */
function extract(zip, dest, prefix = "") {
  const base = path.resolve(dest);
  for (const entry of zip.getEntries()) {
    const name = entry.entryName.replace(/\\/g, "/");
    if (!name.startsWith(prefix) || entry.isDirectory) continue;
    const target = path.resolve(base, name.slice(prefix.length));
    if (!target.startsWith(base + path.sep)) throw new Error(`Unsafe path in file: ${name}`);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, entry.getData());
  }
}

/** .mcworld = zip of the world folder's contents. */
function exportWorld(worldDir, dest) {
  const zip = new AdmZip();
  zip.addLocalFolder(worldDir);
  zip.writeZip(dest);
}

/** Imports a .mcworld into the first world root; returns the new world's folder. */
function importWorld(file, worldRoots) {
  if (!worldRoots.length) throw new Error("Bedrock's data folder wasn't found.");
  const zip = new AdmZip(file);
  const names = zip.getEntries().map(e => e.entryName.replace(/\\/g, "/"));
  // Usually level.dat sits at the top; some tools wrap the world in one folder.
  let prefix = "";
  if (!names.includes("level.dat")) {
    const nested = names.find(n => /^[^/]+\/level\.dat$/.test(n));
    if (!nested) throw new Error("This file isn't a Bedrock world (.mcworld).");
    prefix = nested.slice(0, -"level.dat".length);
  }
  const folder = randomFolderName();
  const dest = path.join(worldRoots[0], "minecraftWorlds", folder);
  extract(zip, dest, prefix);
  return dest;
}

// Bedrock names world folders with 12 random base64-ish characters.
function randomFolderName() {
  return require("crypto").randomBytes(9).toString("base64").replace(/\+/g, "-").replace(/\//g, "_");
}

// ---- World backups (Hearth's snapshots for Bedrock) --------------------------------------

const KEEP_BACKUPS = 10;
const backupDir = (backupsRoot, worldDir) => path.join(backupsRoot, path.basename(worldDir));

function listBackups(backupsRoot, worldDir) {
  const dir = backupDir(backupsRoot, worldDir);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(n => n.endsWith(".json"))
    .map(n => { try { return JSON.parse(fs.readFileSync(path.join(dir, n), "utf8")); } catch { return null; } })
    .filter(Boolean)
    .sort((a, b) => b.created - a.created);
}

function backupWorld(backupsRoot, worldDir, label) {
  const dir = backupDir(backupsRoot, worldDir);
  fs.mkdirSync(dir, { recursive: true });
  const id = `${Date.now()}`;
  const file = path.join(dir, `${id}.mcworld`);
  exportWorld(worldDir, file);
  const meta = { id, label: label || "Backup", created: Date.now(), size: fs.statSync(file).size };
  fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(meta, null, 2));
  for (const old of listBackups(backupsRoot, worldDir).slice(KEEP_BACKUPS)) deleteBackup(backupsRoot, worldDir, old.id);
  return meta;
}

function deleteBackup(backupsRoot, worldDir, id) {
  const dir = backupDir(backupsRoot, worldDir);
  for (const ext of [".mcworld", ".json"]) fs.rmSync(path.join(dir, path.basename(id) + ext), { force: true });
}

/** Replaces the world with a backup (the caller backs up the current state first). */
function restoreWorld(backupsRoot, worldDir, id) {
  const file = path.join(backupDir(backupsRoot, worldDir), `${path.basename(id)}.mcworld`);
  if (!fs.existsSync(file)) throw new Error("That backup no longer exists.");
  const zip = new AdmZip(file);
  const temp = `${worldDir}.hearth-restore`;
  fs.rmSync(temp, { recursive: true, force: true });
  extract(zip, temp);
  if (!fs.existsSync(path.join(temp, "level.dat"))) { fs.rmSync(temp, { recursive: true, force: true }); throw new Error("That backup is damaged."); }
  fs.rmSync(worldDir, { recursive: true, force: true });
  fs.renameSync(temp, worldDir);
}

// ---- Add-ons (resource packs, behavior packs, skin packs, world templates) ---------------

const PACK_DIRS = {
  resources: "resource_packs",
  data: "behavior_packs",
  script: "behavior_packs",
  client_data: "behavior_packs",
  skin_pack: "skin_packs",
  world_template: "world_templates"
};
const TYPE_LABEL = { resource_packs: "Resource pack", behavior_packs: "Behavior pack", skin_packs: "Skin pack", world_templates: "World template" };

/** Bedrock manifests may contain comments; strip them before parsing. */
function parseManifest(text) {
  return JSON.parse(text.replace(/^﻿/, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"])\/\/.*$/gm, "$1"));
}

function packDirFor(manifest) {
  for (const m of manifest.modules || []) if (PACK_DIRS[m.type]) return PACK_DIRS[m.type];
  return null;
}

/** Reads a localized name ("pack.name") from texts/en_US.lang when the manifest uses one. */
function displayName(name, readText) {
  if (!name || !/^pack\./.test(name)) return name || "Unnamed pack";
  const lang = readText("texts/en_US.lang") || "";
  const line = lang.split(/\r?\n/).find(l => l.startsWith(`${name}=`));
  return line ? line.slice(name.length + 1).replace(/\t*#.*$/, "").trim() : name;
}

const safeName = s => String(s).replace(/[^\w .-]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 48) || "pack";

/** Installs a .mcpack / .mcaddon / .mctemplate (or a .zip of one). Returns [{ name, type }]. */
function installAddon(file, packRoot) {
  if (!packRoot) throw new Error("Bedrock's data folder wasn't found.");
  const installed = [];
  installFromZip(new AdmZip(file), packRoot, installed, 0);
  if (!installed.length) throw new Error("No Bedrock packs were found in that file.");
  return installed;
}

function installFromZip(zip, packRoot, installed, depth) {
  const entries = zip.getEntries();
  const names = entries.map(e => e.entryName.replace(/\\/g, "/"));
  const prefixes = names.filter(n => /^([^/]+\/)?manifest\.json$/.test(n)).map(n => n.slice(0, -"manifest.json".length));

  for (const prefix of prefixes) {
    const readText = rel => { const e = zip.getEntry(prefix + rel); return e ? zip.readAsText(e) : null; };
    const manifest = parseManifest(readText("manifest.json"));
    const dirName = packDirFor(manifest);
    if (!dirName) continue;
    const header = manifest.header || {};
    const name = displayName(header.name, readText);
    const dest = path.join(packRoot, dirName, safeName(`${name}_${String(header.uuid || "").slice(0, 8)}`));
    fs.rmSync(dest, { recursive: true, force: true }); // reinstalling replaces the old copy
    try { extract(zip, dest, prefix); } catch (e) { fs.rmSync(dest, { recursive: true, force: true }); throw e; }
    installed.push({ name, type: TYPE_LABEL[dirName], version: (header.version || []).join?.(".") || "" });
  }

  // A .mcaddon often holds .mcpack files inside it.
  if (depth < 2) {
    for (const entry of entries) {
      if (!/\.(mcpack|mcaddon|mctemplate|zip)$/i.test(entry.entryName)) continue;
      installFromZip(new AdmZip(entry.getData()), packRoot, installed, depth + 1);
    }
  }
}

function listPacks(packRoots) {
  const packs = [];
  const seen = new Set();
  for (const root of packRoots) {
    for (const dirName of Object.keys(TYPE_LABEL)) {
      const dir = path.join(root, dirName);
      if (!fs.existsSync(dir)) continue;
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!e.isDirectory()) continue;
        const packDir = path.join(dir, e.name);
        let manifest;
        try { manifest = parseManifest(fs.readFileSync(path.join(packDir, "manifest.json"), "utf8")); } catch { continue; }
        const header = manifest.header || {};
        const key = `${header.uuid}|${dirName}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const readText = rel => { try { return fs.readFileSync(path.join(packDir, rel), "utf8"); } catch { return null; } };
        let icon = null;
        try { const f = path.join(packDir, "pack_icon.png"); if (fs.statSync(f).size < 300 * 1024) icon = `data:image/png;base64,${fs.readFileSync(f).toString("base64")}`; } catch { /* none */ }
        packs.push({
          dir: packDir,
          name: displayName(header.name, readText),
          description: displayName(header.description, readText) === "Unnamed pack" ? "" : displayName(header.description, readText),
          version: Array.isArray(header.version) ? header.version.join(".") : String(header.version || ""),
          type: TYPE_LABEL[dirName],
          icon
        });
      }
    }
  }
  return packs.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
}

function removePack(packRoots, dir) {
  const resolved = path.resolve(dir);
  const ok = packRoots.some(root => Object.keys(TYPE_LABEL).some(d => path.dirname(resolved) === path.resolve(root, d)));
  if (!ok) throw new Error("That pack wasn't found.");
  fs.rmSync(resolved, { recursive: true, force: true });
}

module.exports = {
  locate, findLauncher, isRunning, launch,
  listWorlds, checkWorld, exportWorld, importWorld,
  listBackups, backupWorld, deleteBackup, restoreWorld,
  installAddon, listPacks, removePack
};
