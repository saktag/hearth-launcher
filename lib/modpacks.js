// Modrinth modpacks (.mrpack): install into an instance, and update in place.
// Format: https://support.modrinth.com/en/articles/8802351-modrinth-modpack-format-mrpack
const fs = require("fs");
const path = require("path");
const AdmZip = require("adm-zip");
const modrinth = require("./modrinth");
const crypto = require("crypto");
const { download, eachLimit } = require("./net");

const LOADER_KEYS = { "fabric-loader": "fabric", "quilt-loader": "quilt", forge: "forge", neoforge: "neoforge" };

function readPack(file) {
  const zip = new AdmZip(file);
  const entry = zip.getEntry("modrinth.index.json");
  if (!entry) throw new Error("This file isn't a Modrinth modpack (.mrpack).");
  const index = JSON.parse(zip.readAsText(entry));
  const mc = index.dependencies?.minecraft;
  if (!mc) throw new Error("The modpack doesn't say which Minecraft version it needs.");

  let loader = null;
  for (const [key, type] of Object.entries(LOADER_KEYS)) {
    if (index.dependencies[key]) loader = { type, version: index.dependencies[key] };
  }
  // Modpacks list Forge as "47.2.0"; the Forge maven needs "1.20.1-47.2.0".
  if (loader?.type === "forge" && !loader.version.startsWith(`${mc}-`)) loader.version = `${mc}-${loader.version}`;
  return { zip, index, mc, loader, name: index.name, versionNumber: index.versionId };
}

// Never let a pack write outside the instance folder.
function safeJoin(base, rel) {
  const target = path.resolve(base, rel);
  if (!target.startsWith(path.resolve(base) + path.sep)) throw new Error(`Modpack contains an unsafe path: ${rel}`);
  return target;
}

/**
 * Writes the pack into gameDir. Files the previous pack version installed but this one
 * no longer has are removed; worlds and anything the player added are left alone.
 * Returns the list of files the pack owns (for the next update).
 */
async function applyPack(gameDir, pack, previousFiles = [], { log = () => {}, progress = () => {} } = {}) {
  const files = pack.index.files.filter(f => f.env?.client !== "unsupported");
  const owned = new Set();

  let done = 0;
  progress({ label: "Downloading modpack files", done, total: files.length });
  await eachLimit(files, 6, async f => {
    const dest = safeJoin(gameDir, f.path);
    let lastError;
    for (const url of f.downloads) {
      try { await download(url, dest, f.hashes.sha1); lastError = null; break; } catch (e) { lastError = e; }
    }
    if (lastError) throw new Error(`Couldn't download ${f.path}: ${lastError.message}`);
    owned.add(f.path);
    progress({ label: "Downloading modpack files", done: ++done, total: files.length });
  });

  for (const prefix of ["overrides/", "client-overrides/"]) {
    for (const entry of pack.zip.getEntries()) {
      if (entry.isDirectory || !entry.entryName.startsWith(prefix)) continue;
      const rel = entry.entryName.slice(prefix.length);
      const dest = safeJoin(gameDir, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, entry.getData());
      if (rel.startsWith("mods/")) owned.add(rel);
    }
  }

  for (const rel of previousFiles) {
    if (owned.has(rel)) continue;
    try { fs.rmSync(safeJoin(gameDir, rel), { force: true }); log(`Removed ${rel} (no longer in the pack)`); } catch { /* ignore */ }
  }
  return [...owned];
}

/** Downloads a pack version from Modrinth to the cache and returns its path. */
async function downloadPackVersion(cacheDir, versionId) {
  const version = await modrinth.getVersion(versionId);
  if (!version) throw new Error("That modpack version no longer exists.");
  const file = modrinth.primaryFile(version);
  const dest = path.join(cacheDir, "modpacks", path.basename(file.filename));
  await download(file.url, dest, file.hashes.sha1);
  return { file: dest, version };
}

/**
 * Newest version of the pack for the same Minecraft version (stable releases preferred),
 * or null if the instance is already on it.
 */
async function checkUpdate(modpack, mc) {
  const versions = (await modrinth.getProjectVersions(modpack.projectId, { mc })) || [];
  const current = versions.find(v => v.id === modpack.versionId);
  const newer = versions.filter(v => !current || new Date(v.date_published) > new Date(current.date_published));
  const latest = newer.find(v => v.version_type === "release") || (current?.version_type !== "release" ? newer[0] : null);
  return latest && latest.id !== modpack.versionId
    ? { versionId: latest.id, versionNumber: latest.version_number, name: latest.name }
    : null;
}

// ---- Export ------------------------------------------------------------------

const PACK_LOADER_KEY = { fabric: "fabric-loader", quilt: "quilt-loader", forge: "forge", neoforge: "neoforge" };
// Folders and files from the instance that go into the pack (worlds, logs and caches stay out).
const EXPORT_DIRS = ["config", "resourcepacks", "shaderpacks", "kubejs", "defaultconfigs"];
const EXPORT_FILES = ["options.txt", "servers.dat"];

function walk(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, base, out);
    else if (entry.isFile()) out.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return out;
}

/**
 * Writes the instance as a .mrpack. Enabled mods Modrinth knows are linked by URL;
 * everything else (unknown jars, configs, resource packs…) is bundled in overrides/.
 */
async function exportPack(gameDir, instance, loaderVersion, dest) {
  const modsDir = path.join(gameDir, "mods");
  const jars = fs.existsSync(modsDir) ? fs.readdirSync(modsDir).filter(n => n.endsWith(".jar")) : [];
  const sha1s = new Map(jars.map(n => [n, crypto.createHash("sha1").update(fs.readFileSync(path.join(modsDir, n))).digest("hex")]));
  let known = {};
  try { known = (await modrinth.versionsFromHashes([...sha1s.values()])) || {}; } catch { /* offline: bundle everything */ }

  const zip = new AdmZip();
  const files = [];
  for (const name of jars) {
    const sha1 = sha1s.get(name);
    const file = known[sha1]?.files?.find(f => f.hashes?.sha1 === sha1);
    if (file) {
      files.push({ path: `mods/${name}`, hashes: { sha1, sha512: file.hashes.sha512 }, env: { client: "required", server: "required" }, downloads: [file.url], fileSize: file.size });
    } else {
      zip.addLocalFile(path.join(modsDir, name), "overrides/mods");
    }
  }
  let bundled = jars.length - files.length;
  for (const dir of EXPORT_DIRS) {
    for (const rel of walk(path.join(gameDir, dir))) {
      zip.addLocalFile(path.join(gameDir, dir, rel), path.posix.dirname(`overrides/${dir}/${rel}`));
      bundled++;
    }
  }
  for (const name of EXPORT_FILES) {
    if (fs.existsSync(path.join(gameDir, name))) { zip.addLocalFile(path.join(gameDir, name), "overrides"); bundled++; }
  }

  const dependencies = { minecraft: instance.version };
  if (instance.loader?.type && loaderVersion) {
    let v = loaderVersion;
    // Packs list Forge without the Minecraft prefix/suffix ("47.2.0").
    if (instance.loader.type === "forge") v = v.replace(`${instance.version}-`, "").replace(new RegExp(`-${instance.version.replace(/\./g, "\\.")}$`), "");
    dependencies[PACK_LOADER_KEY[instance.loader.type]] = v;
  }
  const index = { formatVersion: 1, game: "minecraft", versionId: "1.0.0", name: instance.name, summary: "Exported from Hearth", files, dependencies };
  zip.addFile("modrinth.index.json", Buffer.from(JSON.stringify(index, null, 2)));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  zip.writeZip(dest);
  return { linked: files.length, bundled };
}

module.exports = { readPack, applyPack, downloadPackVersion, checkUpdate, exportPack };
