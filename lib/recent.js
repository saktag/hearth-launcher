// "Jump back in" on Home: recent worlds and saved servers across all instances,
// so a player can go straight into one with a single click (Minecraft's quick play).
const fs = require("fs");
const path = require("path");
const files = require("./files");

/** Minimal reader for uncompressed big-endian NBT (servers.dat is stored this way). */
function readNbt(buf) {
  let o = 0;
  const u8 = () => buf.readUInt8(o++);
  const i16 = () => { const v = buf.readInt16BE(o); o += 2; return v; };
  const i32 = () => { const v = buf.readInt32BE(o); o += 4; return v; };
  const str = () => { const n = buf.readUInt16BE(o); o += 2; const s = buf.toString("utf8", o, o + n); o += n; return s; };
  const payload = type => {
    switch (type) {
      case 1: return buf.readInt8(o++);
      case 2: return i16();
      case 3: return i32();
      case 4: { const v = buf.readBigInt64BE(o); o += 8; return v; }
      case 5: { const v = buf.readFloatBE(o); o += 4; return v; }
      case 6: { const v = buf.readDoubleBE(o); o += 8; return v; }
      case 7: { const n = i32(); o += n; return null; }
      case 8: return str();
      case 9: { const t = u8(); const n = i32(); const list = []; for (let k = 0; k < n; k++) list.push(payload(t)); return list; }
      case 10: { const obj = {}; for (;;) { const t = u8(); if (t === 0) return obj; const name = str(); obj[name] = payload(t); } }
      case 11: { const n = i32(); o += n * 4; return null; }
      case 12: { const n = i32(); o += n * 8; return null; }
      default: throw new Error(`Unknown NBT tag ${type}`);
    }
  };
  if (u8() !== 10) throw new Error("Not an NBT compound");
  str();
  return payload(10);
}

function listServers(gameDir) {
  const file = path.join(gameDir, "servers.dat");
  if (!fs.existsSync(file)) return [];
  const root = readNbt(fs.readFileSync(file));
  return (root.servers || [])
    .filter(s => s && typeof s.ip === "string" && s.ip.trim())
    .map(s => ({ name: s.name || s.ip, address: s.ip.trim(), icon: typeof s.icon === "string" && s.icon ? `data:image/png;base64,${s.icon}` : null }));
}

/** Quick play into a world (--quickPlaySingleplayer) exists from Minecraft 1.20. */
function canOpenWorld(version) {
  const v = String(version);
  let m = v.match(/^1\.(\d+)/);
  if (m) return Number(m[1]) >= 20;
  m = v.match(/^(\d\d)w\d\d/);
  if (m) return Number(m[1]) >= 24;
  m = v.match(/^(\d\d)\./); // year-numbered releases (26.1 and later)
  return Boolean(m && Number(m[1]) >= 25);
}

function worldIcon(dir) {
  const file = path.join(dir, "icon.png");
  try { return fs.statSync(file).size < 256 * 1024 ? `data:image/png;base64,${fs.readFileSync(file).toString("base64")}` : null; } catch { return null; }
}

/**
 * @param {string} instancesRoot folder that holds one folder per instance
 * @param {object[]} instances
 * @returns {{kind:"world"|"server", instanceId:string, name:string, target:string, icon:string|null, time:number}[]}
 */
function listRecent(instancesRoot, instances, limit = 8) {
  const items = [];
  for (const inst of instances) {
    const dir = path.join(instancesRoot, inst.id);
    if (canOpenWorld(inst.version)) {
      try {
        for (const w of files.listWorlds(dir).slice(0, 3)) {
          items.push({ kind: "world", instanceId: inst.id, name: w.name, target: w.name, icon: w.hasIcon ? worldIcon(path.join(dir, w.path)) : null, time: w.modified });
        }
      } catch { /* unreadable saves folder */ }
    }
    try {
      for (const s of listServers(dir).slice(0, 2)) {
        items.push({ kind: "server", instanceId: inst.id, name: s.name, target: s.address, icon: s.icon, time: inst.lastPlayed || 0 });
      }
    } catch { /* damaged servers.dat */ }
  }
  return items.sort((a, b) => b.time - a.time).slice(0, limit);
}

module.exports = { listRecent, listServers, readNbt, canOpenWorld };
