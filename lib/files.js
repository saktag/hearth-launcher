// Read-only views of an instance folder for the instance page: files, worlds and logs.
const fs = require("fs");
const path = require("path");

/** Resolves rel inside base, refusing anything that escapes it. */
function inside(base, rel = "") {
  const root = path.resolve(base);
  const target = path.resolve(root, rel);
  if (target !== root && !target.startsWith(root + path.sep)) throw new Error("That path is outside the instance folder.");
  return target;
}

function listDir(gameDir, rel = "") {
  const dir = inside(gameDir, rel);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(e => e.isDirectory() || e.isFile())
    .map(e => {
      const full = path.join(dir, e.name);
      const stat = fs.statSync(full);
      return {
        name: e.name,
        path: path.posix.join(rel.split(path.sep).join("/"), e.name),
        dir: e.isDirectory(),
        size: e.isDirectory() ? null : stat.size,
        items: e.isDirectory() ? safeCount(full) : null,
        modified: stat.mtimeMs
      };
    })
    .sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
}

function safeCount(dir) {
  try { return fs.readdirSync(dir).length; } catch { return 0; }
}

function folderSize(dir) {
  let total = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    try { total += e.isDirectory() ? folderSize(full) : fs.statSync(full).size; } catch { /* skip */ }
  }
  return total;
}

function listWorlds(gameDir) {
  const saves = path.join(gameDir, "saves");
  if (!fs.existsSync(saves)) return [];
  return fs.readdirSync(saves, { withFileTypes: true })
    .filter(e => e.isDirectory() && fs.existsSync(path.join(saves, e.name, "level.dat")))
    .map(e => {
      const dir = path.join(saves, e.name);
      const stat = fs.statSync(path.join(dir, "level.dat"));
      return { name: e.name, path: `saves/${e.name}`, modified: stat.mtimeMs, size: folderSize(dir), hasIcon: fs.existsSync(path.join(dir, "icon.png")) };
    })
    .sort((a, b) => b.modified - a.modified);
}

/** Last part of logs/latest.log (the whole file can be many MB). */
function readLatestLog(gameDir, maxBytes = 512 * 1024) {
  const file = path.join(gameDir, "logs", "latest.log");
  if (!fs.existsSync(file)) return { text: "", modified: null };
  const { size, mtimeMs } = fs.statSync(file);
  const fd = fs.openSync(file, "r");
  try {
    const length = Math.min(size, maxBytes);
    const buf = Buffer.alloc(length);
    fs.readSync(fd, buf, 0, length, size - length);
    let text = buf.toString("utf8");
    if (length < size) text = text.slice(text.indexOf("\n") + 1);
    return { text, modified: mtimeMs, truncated: length < size };
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = { inside, listDir, listWorlds, readLatestLog };
