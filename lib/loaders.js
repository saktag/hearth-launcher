// Mod loaders: Fabric, Quilt, Forge and NeoForge.
// Each install produces a version JSON in versions/<id>/ that inherits from vanilla,
// which minecraft-launcher-core launches as a "custom" version.
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const AdmZip = require("adm-zip");
const { fetchJson, download } = require("./net");

const LOADERS = {
  fabric: "Fabric",
  quilt: "Quilt",
  forge: "Forge",
  neoforge: "NeoForge"
};

// ---- Available versions ------------------------------------------------------

async function listLoaderVersions(loader, mc) {
  switch (loader) {
    case "fabric": {
      const list = await fetchJson(`https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mc)}`);
      return list.map(x => ({ id: x.loader.version, stable: x.loader.stable !== false }));
    }
    case "quilt": {
      const list = await fetchJson(`https://meta.quiltmc.org/v3/versions/loader/${encodeURIComponent(mc)}`);
      return list.map(x => ({ id: x.loader.version, stable: !/beta|pre|rc/i.test(x.loader.version) }));
    }
    case "forge": {
      const [meta, promos] = await Promise.all([
        fetchJson("https://files.minecraftforge.net/net/minecraftforge/forge/maven-metadata.json"),
        fetchJson("https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json").catch(() => ({ promos: {} }))
      ]);
      const recommended = promos.promos?.[`${mc}-recommended`];
      return (meta[mc] || []).slice().reverse().map(full => {
        const short = full.slice(mc.length + 1).replace(new RegExp(`-${mc.replace(/\./g, "\\.")}$`), "");
        return { id: full, label: short, stable: short === recommended };
      });
    }
    case "neoforge": {
      const { versions } = await fetchJson("https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge");
      const prefix = neoforgePrefix(mc);
      if (!prefix) return [];
      return versions.filter(v => v.startsWith(prefix)).reverse().map(v => ({ id: v, stable: !/beta|alpha/.test(v) }));
    }
    default:
      return [];
  }
}

// NeoForge versions encode the Minecraft version: 1.21.1 -> 21.1.x, 26.1.2 -> 26.1.2.x
function neoforgePrefix(mc) {
  const parts = mc.split(".").map(Number);
  if (parts.some(Number.isNaN)) return null;
  if (parts[0] === 1) return parts[1] >= 20 && !(parts[1] === 20 && (parts[2] || 0) < 2) ? `${parts[1]}.${parts[2] || 0}.` : null;
  return `${parts[0]}.${parts[1]}.${parts[2] || 0}.`;
}

function pickDefault(list) {
  return (list.find(v => v.stable) || list[0])?.id ?? null;
}

// ---- Installing --------------------------------------------------------------

/**
 * Makes sure the loader is installed and returns its version id (folder under versions/).
 * @param {object} o { root, mc, loader, loaderVersion, javaPath, log }
 */
async function installLoader({ root, mc, loader, loaderVersion, javaPath, log }) {
  if (!LOADERS[loader]) throw new Error(`Unknown mod loader: ${loader}`);
  if (!loaderVersion) {
    loaderVersion = pickDefault(await listLoaderVersions(loader, mc));
    if (!loaderVersion) throw new Error(`${LOADERS[loader]} isn't available for Minecraft ${mc}.`);
  } else if (loader === "forge") {
    // Old Forge builds carry a "-<mc>" suffix ("1.8.9-11.15.1.2318-1.8.9"); accept the short form too.
    const known = await listLoaderVersions("forge", mc).catch(() => []);
    const full = loaderVersion.startsWith(`${mc}-`) ? loaderVersion : `${mc}-${loaderVersion}`;
    loaderVersion = known.find(v => v.id === full || v.id.startsWith(`${full}-`))?.id || full;
  }

  if (loader === "fabric" || loader === "quilt") {
    const url = loader === "fabric"
      ? `https://meta.fabricmc.net/v2/versions/loader/${mc}/${loaderVersion}/profile/json`
      : `https://meta.quiltmc.org/v3/versions/loader/${mc}/${loaderVersion}/profile/json`;
    const id = `${mc}-${loader}-${loaderVersion}`;
    const file = versionFile(root, id);
    if (!fs.existsSync(file)) {
      log(`Installing ${LOADERS[loader]} ${loaderVersion}…`);
      const json = await fetchJson(url);
      json.id = id;
      writeJson(file, json);
    }
    return id;
  }

  // Forge / NeoForge come as installer jars.
  const installerUrl = loader === "forge"
    ? `https://maven.minecraftforge.net/net/minecraftforge/forge/${loaderVersion}/forge-${loaderVersion}-installer.jar`
    : `https://maven.neoforged.net/releases/net/neoforged/neoforge/${loaderVersion}/neoforge-${loaderVersion}-installer.jar`;
  const installer = path.join(root, "cache", "installers", path.basename(installerUrl));
  const markerFile = path.join(root, "cache", "installers", `${path.basename(installerUrl)}.id`);
  if (fs.existsSync(markerFile)) {
    const id = fs.readFileSync(markerFile, "utf8");
    if (fs.existsSync(versionFile(root, id))) return id;
  }

  log(`Downloading ${LOADERS[loader]} ${loaderVersion} installer…`);
  await download(installerUrl, installer);
  const profile = JSON.parse(new AdmZip(installer).readAsText("install_profile.json"));

  let id;
  if (profile.versionInfo) {
    id = installLegacyForge(root, installer, profile);
  } else {
    id = profile.version;
    log(`Running the ${LOADERS[loader]} installer (this can take a minute)…`);
    const profiles = path.join(root, "launcher_profiles.json");
    if (!fs.existsSync(profiles)) writeJson(profiles, { profiles: {} });
    await run(javaPath, ["-jar", installer, "--installClient", root], root, log);
    if (!fs.existsSync(versionFile(root, id))) throw new Error(`The ${LOADERS[loader]} installer finished but ${id} wasn't created.`);
  }
  fs.writeFileSync(markerFile, id);
  return id;
}

// Forge for 1.12.1 and older: no headless installer, so unpack it ourselves.
function installLegacyForge(root, installer, profile) {
  const info = profile.versionInfo;
  const [group, artifact, version] = profile.install.path.split(":");
  const libDir = path.join(root, "libraries", ...group.split("."), artifact, version);
  fs.mkdirSync(libDir, { recursive: true });
  fs.writeFileSync(path.join(libDir, `${artifact}-${version}.jar`), new AdmZip(installer).readFile(profile.install.filePath));

  info.libraries = info.libraries
    .filter(lib => lib.clientreq !== false)
    .map(({ name, url }) => ({ name, url: url || "https://libraries.minecraft.net/" }));
  writeJson(versionFile(root, info.id), info);
  return info.id;
}

function run(cmd, args, cwd, log) {
  return new Promise((resolve, reject) => {
    const child = execFile(cmd, args, { cwd, maxBuffer: 64 * 1024 * 1024 }, error => {
      if (error) reject(new Error(`Installer failed: ${error.message.split("\n")[0]}`));
      else resolve();
    });
    const forward = data => String(data).split(/\r?\n/).filter(Boolean).forEach(log);
    child.stdout.on("data", forward);
    child.stderr.on("data", forward);
  });
}

// ---- Launch helpers ----------------------------------------------------------

/** JVM arguments a loader's version JSON adds (needed by modern Forge/NeoForge). */
function loaderJvmArgs(root, id) {
  const json = JSON.parse(fs.readFileSync(versionFile(root, id), "utf8"));
  const vars = {
    "${library_directory}": path.join(root, "libraries"),
    "${classpath_separator}": path.delimiter,
    "${version_name}": id
  };
  return (json.arguments?.jvm || [])
    .filter(arg => typeof arg === "string")
    .map(arg => arg.replace(/\$\{[a-z_]+\}/g, key => vars[key] ?? key));
}

const versionFile = (root, id) => path.join(root, "versions", id, `${id}.json`);
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

module.exports = { LOADERS, listLoaderVersions, installLoader, loaderJvmArgs, pickDefault };
