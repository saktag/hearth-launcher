// Thin client for the public Modrinth API (https://docs.modrinth.com/api/).
const API = "https://api.modrinth.com/v2";
const HEADERS = { "User-Agent": "hearth-launcher/2.5.1 (desktop Minecraft launcher)" };

async function call(pathname, { method = "GET", body, query } = {}) {
  const url = new URL(API + pathname);
  for (const [k, v] of Object.entries(query || {})) {
    if (v != null) url.searchParams.set(k, typeof v === "string" ? v : JSON.stringify(v));
  }
  const res = await fetch(url, {
    method,
    headers: { ...HEADERS, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Modrinth returned ${res.status}`);
  return res.json();
}

/** type: "mod" | "modpack" | "resourcepack" | "shader" */
function search({ query = "", type = "mod", mc, loader, offset = 0, limit = 20 }) {
  const facets = [[`project_type:${type}`]];
  if (mc) facets.push([`versions:${mc}`]);
  // loader may be one name or a list of alternatives (e.g. Quilt also runs Fabric mods).
  if (loader && type === "mod") facets.push([].concat(loader).map(l => `categories:${l}`));
  return call("/search", { query: { query, facets, offset: String(offset), limit: String(limit), index: query ? "relevance" : "downloads" } });
}

const getProject = id => call(`/project/${encodeURIComponent(id)}`);
const getProjects = ids => (ids.length ? call("/projects", { query: { ids } }) : []);
const getVersion = id => call(`/version/${encodeURIComponent(id)}`);

function getProjectVersions(id, { mc, loader } = {}) {
  return call(`/project/${encodeURIComponent(id)}/version`, {
    query: { game_versions: mc ? [mc] : undefined, loaders: loader ? [].concat(loader) : undefined }
  });
}

/** sha1 -> version, for files Modrinth knows about. */
const versionsFromHashes = hashes =>
  hashes.length ? call("/version_files", { method: "POST", body: { hashes, algorithm: "sha1" } }) : {};

/** sha1 -> newest compatible version. */
const latestForHashes = (hashes, { mc, loader }) =>
  hashes.length
    ? call("/version_files/update", { method: "POST", body: { hashes, algorithm: "sha1", loaders: [].concat(loader), game_versions: [mc] } })
    : {};

const primaryFile = version => version.files.find(f => f.primary) || version.files[0];

module.exports = { search, getProject, getProjects, getVersion, getProjectVersions, versionsFromHashes, latestForHashes, primaryFile };
