// Low-end PC mode: looks at this computer, then makes one instance run as fast as it can.
// Boost = FPS mods (Sodium and friends), video settings that suit the PC, and the right memory.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const mods = require("./mods");

const run = (cmd, args) => new Promise(resolve =>
  execFile(cmd, args, { timeout: 8000, windowsHide: true }, (err, out) => resolve(err ? "" : String(out))));

const hex = n => Number(n || 0).toString(16).padStart(4, "0");
const VENDORS = { 0x10de: "NVIDIA", 0x1002: "AMD", 0x8086: "Intel", 0x106b: "Apple" };

/** The graphics card's name, from Electron first, then the system's own tools. */
async function gpuName(device) {
  if (device?.deviceString) return device.deviceString;
  if (process.platform === "linux" && device?.vendorId) {
    const out = await run("lspci", ["-mm", "-d", `${hex(device.vendorId)}:${hex(device.deviceId)}`]);
    const fields = out.split("\n")[0]?.match(/"([^"]*)"/g)?.map(s => s.slice(1, -1)) || [];
    const model = fields[2] || "";
    const name = model.match(/\[([^\]]+)\]/)?.[1] || model; // "GF108 [GeForce GT 730]" -> "GeForce GT 730"
    if (name) return `${VENDORS[device.vendorId] || fields[1] || ""} ${name}`.trim();
  }
  if (process.platform === "win32") {
    const out = await run("powershell.exe", ["-NoProfile", "-Command", "(Get-CimInstance Win32_VideoController).Name"]);
    const names = out.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (names.length) return names.find(n => !/basic|virtual|remote/i.test(n)) || names[0];
  }
  if (process.platform === "darwin") {
    const out = await run("system_profiler", ["SPDisplaysDataType"]);
    const name = out.match(/Chipset Model:\s*(.+)/)?.[1]?.trim();
    if (name) return name;
  }
  return device?.vendorId ? `${VENDORS[device.vendorId] || "Unknown"} graphics` : "Unknown graphics";
}

// Rough speed class from the card's name. Checked top to bottom; first match wins.
const GPU_CLASSES = [
  [/llvmpipe|softpipe|swiftshader|basic (display|render)|virtualbox|vmware|mali|adreno|powervr/i, "low"],
  [/apple m\d|rtx|rx\s?[5-9]\d{3}|radeon\s?\d{3,4}m?\b.*(680|780|880|890)|arc\s?[ab]\d/i, "high"],
  [/iris xe|radeon (rx )?vega (8|10|11)\b|radeon 6[0-9]0m|radeon (610|660|680)m|gtx\s?(9[6-8]0|10[5-8]0|16[5-6]0)|rx\s?(4[6-8]0|5[5-9]0)/i, "medium"],
  [/gt\s?\d{3,4}\b|mx\s?[1-3]\d0\b|geforce\s?\d{3}m?\b|gtx\s?(4|5|6|7)\d0|gtx\s?950|quadro (k|nvs|fx)|nvs|intel.*(hd|uhd|gma|g4[15])|(hd|uhd) graphics|radeon (hd|r[2-7]\b|vega 3\b)|radeon(tm)? graphics/i, "low"]
];
const RANK = { low: 0, medium: 1, high: 2 };
const LABELS = { low: "Low-end PC", medium: "Mid-range PC", high: "Strong PC" };

function classify({ gpu, vendorId, ramGb, threads }) {
  let tier = GPU_CLASSES.find(([re]) => re.test(gpu))?.[1];
  if (!tier) tier = vendorId === 0x8086 ? "low" : "medium"; // unknown Intel chips are built-in graphics
  if (ramGb <= 4) tier = "low";
  else if (ramGb <= 8 && tier === "high") tier = "medium";
  if (threads <= 2) tier = "low";
  return tier;
}

/** Memory to give Minecraft, leaving the rest for the system. Bigger packs get a bit more. */
function recommendMemory(ramGb, modCount = 0) {
  let gb = ramGb <= 4 ? 2 : ramGb <= 8 ? 3 : ramGb <= 16 ? 4 : 6;
  if (modCount > 80) gb += 2;
  return Math.max(1, Math.min(gb, Math.floor(ramGb / 2)));
}

let cached = null;
/** What this PC is, and how strong. `electronApp` gives the GPU's PCI ids. */
async function detect(electronApp) {
  if (cached) return cached;
  let device = null;
  try {
    const info = await electronApp.getGPUInfo("complete");
    const devices = info?.gpuDevice || [];
    device = devices.find(d => d.active) || devices[0] || null;
  } catch { /* no GPU info */ }
  const gpu = await gpuName(device);
  const ramGb = Math.round(os.totalmem() / 1024 ** 3);
  const threads = os.cpus().length;
  const cpu = (os.cpus()[0]?.model || "").replace(/\(R\)|\(TM\)|CPU|@.*$/gi, "").replace(/\s+/g, " ").trim();
  const tier = classify({ gpu, vendorId: device?.vendorId, ramGb, threads });
  cached = { gpu, cpu, ramGb, threads, tier, label: LABELS[tier], memoryGb: recommendMemory(ramGb) };
  return cached;
}

// ---- Video settings (options.txt) ------------------------------------------------

// Each setting: the value to use per tier, and how to tell whether the current value is heavier.
// A setting is only ever made lighter: Boost never raises something the player turned down.
const num = v => Number(String(v).replace(/"/g, ""));
const VIDEO = {
  renderDistance:     { low: 6, medium: 10, heavier: (cur, want) => num(cur) > want },
  simulationDistance: { low: 6, medium: 8, heavier: (cur, want) => num(cur) > want },
  graphicsMode:       { low: 0, medium: 0, heavier: (cur, want) => num(cur) > want }, // 0 fast, 1 fancy, 2 fabulous
  fancyGraphics:      { low: false, heavier: cur => String(cur) === "true" }, // before 1.16
  particles:          { low: 1, medium: 1, heavier: (cur, want) => num(cur) < want }, // 0 all, 1 fewer, 2 minimal
  entityShadows:      { low: false, heavier: cur => String(cur) === "true" },
  biomeBlendRadius:   { low: 0, medium: 1, heavier: (cur, want) => num(cur) > want },
  mipmapLevels:       { low: 0, heavier: (cur, want) => num(cur) > want },
  enableVsync:        { low: false, heavier: cur => String(cur) === "true" }
};

/** Writes lighter video settings for this tier. Returns plain-English notes on what changed. */
function applyVideo(gameDir, tier) {
  if (tier === "high") return [];
  const file = path.join(gameDir, "options.txt");
  const lines = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean) : [];
  const index = new Map(lines.map((line, i) => [line.slice(0, line.indexOf(":")), i]));
  const changed = [];
  for (const [key, rule] of Object.entries(VIDEO)) {
    if (!(tier in rule)) continue;
    const want = rule[tier];
    const i = index.get(key);
    if (i === undefined) {
      // Settings the game hasn't written yet. Old-only and new-only keys are both safe: the game skips ones it doesn't know.
      lines.push(`${key}:${want}`);
      changed.push(key);
    } else {
      const cur = lines[i].slice(key.length + 1);
      if (rule.heavier(cur, want)) { lines[i] = `${key}:${want}`; changed.push(key); }
    }
  }
  if (changed.length) fs.writeFileSync(file, lines.join("\n") + "\n");
  const notes = [];
  if (changed.includes("renderDistance")) notes.push(`View distance ${VIDEO.renderDistance[tier]} chunks`);
  if (changed.includes("graphicsMode") || changed.includes("fancyGraphics")) notes.push("Fast graphics");
  if (changed.some(k => ["particles", "entityShadows", "biomeBlendRadius", "mipmapLevels", "simulationDistance", "enableVsync"].includes(k))) notes.push("Lighter effects");
  return notes;
}

// ---- FPS mods --------------------------------------------------------------------

// Modrinth slugs. A "renderer" replaces Minecraft's drawing code, so only one of them may be installed.
const RENDERERS = ["sodium", "embeddium"];
const HELPERS = ["lithium", "ferrite-core", "modernfix", "entityculling", "immediatelyfast"];
// Mods that already do a renderer's job (installed by the player or a modpack).
const RENDERER_TITLES = /sodium|embeddium|rubidium|optifine|optifabric|magnesium|canvas|vulkanmod|nvidium/i;

/**
 * Installs FPS mods that fit the instance. Each one is optional: a mod with no version
 * for this Minecraft/loader is skipped, never forced.
 * hadLoader: whether the instance already had a mod loader before Boost.
 * installMod(slug) installs one project (choosing the loader if the instance has none yet).
 */
async function addFpsMods(gameDir, { hadLoader }, installMod, log = () => {}) {
  const added = [];
  const skipped = [];
  const titles = (await mods.listMods(gameDir)).map(m => `${m.title} ${m.file}`).join(" ");
  const hasRenderer = RENDERER_TITLES.test(titles);
  const queue = hasRenderer ? [] : [RENDERERS];
  queue.push(...HELPERS.map(slug => [slug]));
  let offline = false;
  for (const choices of queue) {
    // A vanilla instance only gets a mod loader if the big FPS mod fits; small helpers alone aren't worth it.
    // After a network failure the rest would fail too, so stop trying.
    if (offline || (!hadLoader && !hasRenderer && !added.length && choices !== queue[0])) { skipped.push(choices.join(" / ")); continue; }
    let done = false;
    for (const slug of choices) {
      try {
        const installed = await withRetry(() => installMod(slug));
        added.push(...installed);
        done = true;
        break;
      } catch (e) {
        log(`Boost: skipped ${slug} (${e.message})`);
        if (isNetworkError(e)) { offline = true; break; } // "no internet" isn't "no version": don't try the next choice
      }
    }
    if (!done) skipped.push(choices.join(" / "));
  }
  return { added, skipped, offline };
}

const isNetworkError = e =>
  /fetch failed|network|timed? ?out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|socket|Modrinth returned 5\d\d|HTTP 5\d\d/i
    .test(`${e?.message} ${e?.cause?.code || ""} ${e?.cause?.message || ""}`);

/** Slow or patchy internet: try twice more before giving up. */
async function withRetry(fn) {
  for (let attempt = 1; ; attempt++) {
    try { return await fn(); } catch (e) {
      if (attempt >= 3 || !isNetworkError(e)) throw e;
      await new Promise(r => setTimeout(r, 2000 * attempt));
    }
  }
}

module.exports = { detect, classify, recommendMemory, applyVideo, addFpsMods, LABELS };
