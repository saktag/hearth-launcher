// Mods inside one instance's mods/ folder: list, install from Modrinth (with dependencies),
// enable/disable, remove, and update.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const AdmZip = require("adm-zip");
const modrinth = require("./modrinth");
const loaders = require("./loaders");
const { download } = require("./net");

const DISABLED = ".disabled";
const hashCache = new Map(); // path -> { key, sha1 }

function modsDir(gameDir) {
  const dir = path.join(gameDir, "mods");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function sha1(file) {
  const stat = fs.statSync(file);
  const key = `${stat.size}:${stat.mtimeMs}`;
  const hit = hashCache.get(file);
  if (hit?.key === key) return hit.sha1;
  const value = crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex");
  hashCache.set(file, { key, sha1: value });
  return value;
}

function localFiles(gameDir) {
  const dir = modsDir(gameDir);
  return fs.readdirSync(dir)
    .filter(name => name.endsWith(".jar") || name.endsWith(`.jar${DISABLED}`))
    .map(name => ({ file: name, enabled: !name.endsWith(DISABLED), sha1: sha1(path.join(dir, name)) }));
}

/** Installed mods, identified through Modrinth where possible. */
async function listMods(gameDir) {
  const files = localFiles(gameDir);
  let versions = {};
  let projects = [];
  try {
    versions = (await modrinth.versionsFromHashes(files.map(f => f.sha1))) || {};
    projects = await modrinth.getProjects([...new Set(Object.values(versions).map(v => v.project_id))]);
  } catch { /* offline: show file names only */ }
  const byId = new Map(projects.map(p => [p.id, p]));

  return files.map(f => {
    const version = versions[f.sha1];
    const project = version && byId.get(version.project_id);
    return {
      ...f,
      title: project?.title || f.file.replace(/\.jar(\.disabled)?$/, ""),
      icon: project?.icon_url || null,
      projectId: version?.project_id || null,
      versionId: version?.id || null,
      versionNumber: version?.version_number || null,
      versionType: version?.version_type || null,
      published: version?.date_published || null,
      dependencies: version?.dependencies || []
    };
  }).sort((a, b) => a.title.localeCompare(b.title));
}

async function installedProjects(gameDir) {
  const map = new Map();
  for (const mod of await listMods(gameDir)) if (mod.projectId) map.set(mod.projectId, mod);
  return map;
}

// ---- Choosing a mod loader automatically ------------------------------------

// When a mod supports several loaders, the first one here that works for the Minecraft version wins.
const PREFERENCE = ["fabric", "neoforge", "forge", "quilt"];
// Quilt also runs Fabric mods.
const accepts = loader => (loader === "quilt" ? ["quilt", "fabric"] : [loader]);

async function loaderAvailable(loader, mc) {
  try { return (await loaders.listLoaderVersions(loader, mc)).length > 0; } catch { return false; }
}

/** Number of mod files in the instance (no network). */
function countFiles(gameDir) {
  return localFiles(gameDir).length;
}

/**
 * Decides which loader an instance should use for a Modrinth project.
 * Keeps the current loader when the mod supports it; otherwise switches if allowed.
 */
async function chooseLoader(projectId, mc, current, canSwitch) {
  const versions = (await modrinth.getProjectVersions(projectId, { mc })) || [];
  const project = await modrinth.getProject(projectId);
  const title = project?.title || "This mod";
  const offered = new Set(versions.flatMap(v => v.loaders || []));
  if (!versions.length) throw new Error(`${title} has no version for Minecraft ${mc}.`);
  if (current && accepts(current).some(l => offered.has(l))) return current;

  const names = PREFERENCE.filter(l => offered.has(l)).map(l => loaders.LOADERS[l]);
  if (current && !canSwitch) {
    throw new Error(`${title} needs ${names.join(" or ") || "a different loader"}, but this instance already uses ${loaders.LOADERS[current]} with other mods. Make a new instance for it.`);
  }
  for (const loader of PREFERENCE) {
    if (offered.has(loader) && await loaderAvailable(loader, mc)) return loader;
  }
  throw new Error(`${title} isn't a mod this launcher can load on Minecraft ${mc}.`);
}

/** Works out which loader a mod .jar was built for, from the files inside it. */
function detectJarLoader(file) {
  let zip;
  try { zip = new AdmZip(file); } catch { return null; }
  const has = name => !!zip.getEntry(name);
  if (has("quilt.mod.json")) return "quilt";
  if (has("fabric.mod.json")) return "fabric";
  if (has("META-INF/neoforge.mods.toml")) return "neoforge";
  if (has("META-INF/mods.toml")) return /modId\s*=\s*"neoforge"/.test(zip.readAsText("META-INF/mods.toml")) ? "neoforge" : "forge";
  if (has("mcmod.info")) return "forge";
  return null;
}

/** First loader that the given jars point to and that exists for this Minecraft version. */
async function detectLoaderForFiles(files, mc) {
  for (const f of files) {
    const loader = detectJarLoader(f);
    if (loader && await loaderAvailable(loader, mc)) return loader;
  }
  return null;
}

/**
 * Installs the newest version of a Modrinth project that fits this instance,
 * plus its required dependencies. Returns the titles that were installed.
 */
async function installProject(gameDir, { mc, loader }, projectId, log = () => {}) {
  const installed = await installedProjects(gameDir);
  const done = [];

  async function install(id, versionId) {
    if (installed.has(id) && !versionId) return;
    let version = versionId ? await modrinth.getVersion(versionId) : null;
    if (!version) {
      const versions = await modrinth.getProjectVersions(id, { mc, loader: accepts(loader) });
      version = versions?.[0];
    }
    const project = await modrinth.getProject(id);
    if (!version) throw new Error(`${project?.title || id} has no version for Minecraft ${mc} with ${loader}.`);

    installed.set(id, { title: project.title });
    for (const dep of version.dependencies || []) {
      if (dep.dependency_type !== "required" || !dep.project_id || installed.has(dep.project_id)) continue;
      await install(dep.project_id, null);
    }
    await writeVersion(gameDir, version, log);
    done.push(project.title);
  }

  await install(projectId, null);
  return done;
}

async function writeVersion(gameDir, version, log) {
  const dir = modsDir(gameDir);
  const file = modrinth.primaryFile(version);
  const name = path.basename(file.filename);
  log(`Downloading ${name}`);
  await download(file.url, path.join(dir, name), file.hashes.sha1);

  // Remove other files from the same project (older versions).
  for (const mod of await listMods(gameDir)) {
    if (mod.projectId === version.project_id && mod.file !== name) fs.rmSync(path.join(dir, mod.file), { force: true });
  }
}

function setEnabled(gameDir, file, enabled) {
  const dir = modsDir(gameDir);
  const name = path.basename(file);
  const base = name.replace(new RegExp(`${DISABLED}$`), "");
  fs.renameSync(path.join(dir, name), path.join(dir, enabled ? base : base + DISABLED));
}

function remove(gameDir, file) {
  fs.rmSync(path.join(modsDir(gameDir), path.basename(file)), { force: true });
}

function addFiles(gameDir, files) {
  const dir = modsDir(gameDir);
  const added = [];
  for (const src of files) {
    if (!src.toLowerCase().endsWith(".jar")) continue;
    fs.copyFileSync(src, path.join(dir, path.basename(src)));
    added.push(path.basename(src));
  }
  return added;
}

/** Mods with a newer compatible version on Modrinth. */
async function checkUpdates(gameDir, { mc, loader }) {
  const mods = await listMods(gameDir);
  const known = mods.filter(m => m.versionId);
  const latest = (await modrinth.latestForHashes(known.map(m => m.sha1), { mc, loader: accepts(loader) })) || {};
  const updates = [];
  for (const m of known) {
    let next = latest[m.sha1];
    if (!next || next.id === m.versionId) continue;
    // Someone on a stable release shouldn't be moved to a beta/alpha: use the newest stable release instead.
    if (next.version_type !== "release" && m.versionType === "release") {
      const versions = (await modrinth.getProjectVersions(m.projectId, { mc, loader: accepts(loader) })) || [];
      next = versions.find(v => v.version_type === "release");
      if (!next || next.id === m.versionId || (m.published && new Date(next.date_published) <= new Date(m.published))) continue;
    }
    updates.push({ file: m.file, title: m.title, from: m.versionNumber, to: next.version_number, versionId: next.id });
  }
  return updates;
}

/** Applies updates; returns [{ from, to }] file names so callers can track renamed files. */
async function applyUpdates(gameDir, updates, log = () => {}) {
  const renamed = [];
  for (const u of updates) {
    const version = await modrinth.getVersion(u.versionId);
    const wasEnabled = !u.file.endsWith(DISABLED);
    await writeVersion(gameDir, version, log);
    const name = path.basename(modrinth.primaryFile(version).filename);
    if (!wasEnabled) setEnabled(gameDir, name, false);
    renamed.push({ from: u.file.replace(new RegExp(`${DISABLED}$`), ""), to: name });
  }
  return renamed;
}

// ---- Tune-up ---------------------------------------------------------------------

/**
 * One-button check-up: update outdated mods, install missing required mods,
 * and report mods that declare each other incompatible or are installed twice.
 */
async function tuneUp(gameDir, { mc, loader }, log = () => {}) {
  const report = { updated: [], renamed: [], added: [], conflicts: [], duplicates: [], problems: [] };

  const updates = await checkUpdates(gameDir, { mc, loader });
  if (updates.length) {
    log(`Tune-up: updating ${updates.length} mod${updates.length === 1 ? "" : "s"}`);
    report.renamed = await applyUpdates(gameDir, updates, log);
    report.updated = updates.map(u => ({ title: u.title, from: u.from, to: u.to }));
  }

  let mods = await listMods(gameDir);
  const titleOf = new Map(mods.filter(m => m.projectId).map(m => [m.projectId, m.title]));

  // Required mods that are missing.
  const missing = new Map(); // projectId -> [needed by]
  for (const mod of mods.filter(m => m.enabled)) {
    for (const dep of mod.dependencies) {
      if (dep.dependency_type !== "required") continue;
      let pid = dep.project_id;
      if (!pid && dep.version_id) pid = (await modrinth.getVersion(dep.version_id).catch(() => null))?.project_id;
      if (!pid || titleOf.has(pid)) continue;
      if (!missing.has(pid)) missing.set(pid, []);
      missing.get(pid).push(mod.title);
    }
  }
  for (const [pid, neededBy] of missing) {
    try {
      const added = await installProject(gameDir, { mc, loader: [].concat(loader)[0] }, pid, log);
      report.added.push(...added.map(title => ({ title, for: neededBy })));
    } catch (e) {
      report.problems.push(`${neededBy.join(", ")} need${neededBy.length === 1 ? "s" : ""} a mod that can't be installed: ${e.message}`);
    }
  }
  if (missing.size) {
    mods = await listMods(gameDir);
    for (const m of mods) if (m.projectId) titleOf.set(m.projectId, m.title);
  }

  // Mods that say they don't work together.
  const seen = new Set();
  for (const mod of mods.filter(m => m.enabled)) {
    for (const dep of mod.dependencies) {
      if (dep.dependency_type !== "incompatible" || !dep.project_id) continue;
      const other = mods.find(m => m.enabled && m.projectId === dep.project_id);
      const key = [mod.projectId, dep.project_id].sort().join("|");
      if (other && !seen.has(key)) {
        seen.add(key);
        report.conflicts.push({ a: mod.title, b: other.title, fileA: mod.file, fileB: other.file });
      }
    }
  }

  // The same mod installed more than once.
  const byProject = new Map();
  for (const m of mods.filter(m => m.projectId && m.enabled)) byProject.set(m.projectId, [...(byProject.get(m.projectId) || []), m.file]);
  for (const [pid, files] of byProject) if (files.length > 1) report.duplicates.push({ title: titleOf.get(pid), files });

  return report;
}

module.exports = { tuneUp, listMods, countFiles, chooseLoader, detectLoaderForFiles, installProject, setEnabled, remove, addFiles, checkUpdates, applyUpdates };
