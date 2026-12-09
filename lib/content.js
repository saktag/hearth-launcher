// Java content that isn't a mod: shader packs, resource packs and datapacks from Modrinth.
// Shaders and resource packs live in the instance; datapacks belong to one world.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const modrinth = require("./modrinth");
const { download } = require("./net");

const KINDS = {
  shader: { folder: "shaderpacks", label: "shader" },
  resourcepack: { folder: "resourcepacks", label: "resource pack" },
  datapack: { folder: null, label: "datapack" }
};

function kindOf(kind) {
  if (!KINDS[kind]) throw new Error(`Unknown content type: ${kind}`);
  return KINDS[kind];
}

/** The folder a kind installs into; datapacks need a world inside saves/. */
function folderFor(gameDir, kind, world) {
  const k = kindOf(kind);
  if (k.folder) return path.join(gameDir, k.folder);
  const saves = path.join(gameDir, "saves");
  const name = path.basename(String(world || ""));
  if (!name || !fs.existsSync(path.join(saves, name, "level.dat"))) throw new Error("Pick a world for the datapack first.");
  return path.join(saves, name, "datapacks");
}

function sha1(file) {
  return crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex");
}

/** Newest version of a project that suits this Minecraft version. */
async function pickVersion(projectId, mc, kind) {
  if (kind === "datapack") {
    const versions = await modrinth.getProjectVersions(projectId, { mc, loader: ["datapack"] });
    if (!versions?.length) throw new Error(`This datapack has no version for Minecraft ${mc}.`);
    return versions[0];
  }
  let versions = await modrinth.getProjectVersions(projectId, { mc });
  // Shaders and resource packs usually work across versions even when not tagged for this one.
  if (!versions?.length) versions = await modrinth.getProjectVersions(projectId, {});
  if (!versions?.length) throw new Error("This project has no downloadable files.");
  if (kind === "shader") return versions.find(v => v.loaders.includes("iris")) || versions[0];
  return versions[0];
}

/** Downloads the project into the right folder, replacing an older file of the same project. */
async function install(gameDir, kind, projectId, { mc, world }, log = () => {}) {
  const dir = folderFor(gameDir, kind, world);
  fs.mkdirSync(dir, { recursive: true });
  const [project, version] = await Promise.all([modrinth.getProject(projectId), pickVersion(projectId, mc, kind)]);
  const file = modrinth.primaryFile(version);
  const name = path.basename(file.filename);
  log(`Downloading ${name}`);
  await download(file.url, path.join(dir, name), file.hashes.sha1);

  for (const item of await list(gameDir, kind, world)) {
    if (item.projectId === projectId && item.file !== name) fs.rmSync(path.join(dir, item.file), { recursive: true, force: true });
  }
  return { title: project?.title || name, file: name };
}

/** What's installed, identified through Modrinth when possible (offline: file names only). */
async function list(gameDir, kind, world) {
  let dir;
  try { dir = folderFor(gameDir, kind, world); } catch { return []; }
  if (!fs.existsSync(dir)) return [];
  const items = fs.readdirSync(dir, { withFileTypes: true })
    .filter(e => e.isDirectory() || /\.zip$/i.test(e.name))
    .map(e => ({ file: e.name, folder: e.isDirectory(), sha1: e.isDirectory() ? null : sha1(path.join(dir, e.name)) }));

  let versions = {};
  let projects = [];
  try {
    const hashes = items.map(i => i.sha1).filter(Boolean);
    versions = hashes.length ? (await modrinth.versionsFromHashes(hashes)) || {} : {};
    projects = await modrinth.getProjects([...new Set(Object.values(versions).map(v => v.project_id))]);
  } catch { /* offline */ }
  const byId = new Map(projects.map(p => [p.id, p]));
  return items.map(i => {
    const v = i.sha1 && versions[i.sha1];
    const p = v && byId.get(v.project_id);
    return { ...i, title: p?.title || i.file.replace(/\.zip$/i, ""), icon: p?.icon_url || null, projectId: v?.project_id || null, versionNumber: v?.version_number || null };
  }).sort((a, b) => a.title.localeCompare(b.title));
}

function remove(gameDir, kind, file, world) {
  fs.rmSync(path.join(folderFor(gameDir, kind, world), path.basename(file)), { recursive: true, force: true });
}

// ---- Active shader (Iris reads config/iris.properties) ------------------------------------

const irisFile = gameDir => path.join(gameDir, "config", "iris.properties");

function readProps(file) {
  try { return fs.readFileSync(file, "utf8").split(/\r?\n/); } catch { return []; }
}

function activeShader(gameDir) {
  const lines = readProps(irisFile(gameDir));
  const get = key => lines.find(l => l.startsWith(`${key}=`))?.slice(key.length + 1);
  return get("enableShaders") === "false" ? null : get("shaderPack") || null;
}

/** Makes Iris load this shader pack (or turns shaders off with null). Keeps Iris's other settings. */
function useShader(gameDir, file) {
  const target = irisFile(gameDir);
  const lines = readProps(target).filter(l => l && !/^(shaderPack|enableShaders)=/.test(l));
  if (file) lines.push(`shaderPack=${path.basename(file)}`);
  lines.push(`enableShaders=${file ? "true" : "false"}`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, lines.join("\n") + "\n");
}

/** Worlds a datapack can go into. */
function worlds(gameDir) {
  const saves = path.join(gameDir, "saves");
  if (!fs.existsSync(saves)) return [];
  return fs.readdirSync(saves, { withFileTypes: true })
    .filter(e => e.isDirectory() && fs.existsSync(path.join(saves, e.name, "level.dat")))
    .map(e => ({ name: e.name, modified: fs.statSync(path.join(saves, e.name, "level.dat")).mtimeMs }))
    .sort((a, b) => b.modified - a.modified);
}

module.exports = { KINDS, install, list, remove, activeShader, useShader, worlds };
