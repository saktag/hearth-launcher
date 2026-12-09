// Small networking helpers: JSON with an on-disk fallback, and verified downloads.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

async function fetchJson(url, cacheFile) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const text = await res.text();
    const data = JSON.parse(text);
    if (cacheFile) {
      fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
      fs.writeFileSync(cacheFile, text);
    }
    return data;
  } catch (error) {
    if (cacheFile && fs.existsSync(cacheFile)) return JSON.parse(fs.readFileSync(cacheFile, "utf8"));
    throw error;
  }
}

function sha1File(file) {
  return crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex");
}

async function download(url, dest, sha1) {
  if (sha1 && fs.existsSync(dest) && sha1File(dest) === sha1) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const buffer = Buffer.from(await res.arrayBuffer());
      if (sha1 && crypto.createHash("sha1").update(buffer).digest("hex") !== sha1) {
        throw new Error(`Checksum mismatch for ${path.basename(dest)}`);
      }
      fs.writeFileSync(dest, buffer);
      return;
    } catch (error) {
      if (attempt >= 3) throw error;
    }
  }
}

// Run `worker` over `items` with a fixed number of parallel workers.
async function eachLimit(items, limit, worker) {
  let next = 0;
  const run = async () => {
    while (next < items.length) await worker(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
}

module.exports = { fetchJson, download, eachLimit };
