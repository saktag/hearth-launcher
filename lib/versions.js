// Mojang's official version list, so every release, snapshot and old beta/alpha is available.
const fs = require("fs");
const path = require("path");
const { fetchJson } = require("./net");

const MANIFEST_URL = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const CACHE_MS = 10 * 60 * 1000;

let cached = null;
let cachedAt = 0;

async function getManifest(root, force = false) {
  if (!force && cached && Date.now() - cachedAt < CACHE_MS) return cached;
  cached = await fetchJson(MANIFEST_URL, path.join(root, "cache", "version_manifest_v2.json"));
  cachedAt = Date.now();
  return cached;
}

async function listVersions(root, force) {
  const manifest = await getManifest(root, force);
  return {
    latest: manifest.latest,
    versions: manifest.versions.map(({ id, type, releaseTime }) => ({ id, type, releaseTime }))
  };
}

async function findVersion(root, id) {
  const entry = (await getManifest(root)).versions.find(v => v.id === id);
  if (!entry) throw new Error(`Minecraft ${id} is not in Mojang's version list.`);
  return entry;
}

// Reads (or downloads) the version JSON into the same place minecraft-launcher-core looks for it.
async function getVersionJson(root, id) {
  const file = path.join(root, "versions", id, `${id}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const entry = await findVersion(root, id);
  return fetchJson(entry.url, file);
}

// Mojang moved to year-based numbers (26.1, 26.2, ...) in 2026. Older tooling assumes "1.x".
function isYearVersion(id) {
  const major = parseInt(String(id).split(".")[0], 10);
  return Number.isFinite(major) && major >= 26;
}

module.exports = { listVersions, findVersion, getVersionJson, isYearVersion };
