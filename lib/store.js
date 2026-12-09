// Settings and instances, saved as JSON in the app's data folder.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DEFAULTS = {
  settings: {
    memoryGb: 4,
    closeOnLaunch: false,
    javaPath: "", // empty = download the right Java automatically
    edition: "java", // "java" | "bedrock": which side of the launcher is shown
    bedrockDir: "", // empty = find Bedrock's com.mojang folder automatically
    discordStatus: true, // show "Playing Hearth" in Discord
    discordShowServer: true // include the server name in that status
  },
  instances: [],
  selectedId: null
};

class Store {
  constructor(file) {
    this.file = file;
    this.data = structuredClone(DEFAULTS);
    try {
      const saved = JSON.parse(fs.readFileSync(file, "utf8"));
      this.data = {
        ...this.data,
        ...saved,
        settings: { ...DEFAULTS.settings, ...saved.settings }
      };
    } catch { /* first run */ }
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  snapshot() {
    return structuredClone(this.data);
  }

  updateSettings(patch = {}) {
    const s = this.data.settings;
    if ("memoryGb" in patch) s.memoryGb = Math.max(1, Math.min(64, Math.round(Number(patch.memoryGb) || 4)));
    if ("closeOnLaunch" in patch) s.closeOnLaunch = Boolean(patch.closeOnLaunch);
    if ("javaPath" in patch) s.javaPath = String(patch.javaPath || "").trim();
    if ("edition" in patch) s.edition = patch.edition === "bedrock" ? "bedrock" : "java";
    if ("bedrockDir" in patch) s.bedrockDir = String(patch.bedrockDir || "").trim();
    if ("discordStatus" in patch) s.discordStatus = Boolean(patch.discordStatus);
    if ("discordShowServer" in patch) s.discordShowServer = Boolean(patch.discordShowServer);
    this.save();
    return this.snapshot();
  }

  getInstance(id) {
    return this.data.instances.find(i => i.id === id) || null;
  }

  upsertInstance({ id, name, version, versionType, loader, modpack }) {
    name = String(name || "").trim().slice(0, 40);
    version = String(version || "").trim();
    if (!name) throw new Error("Give the instance a name.");
    if (!version) throw new Error("Choose a Minecraft version.");

    loader = loader?.type ? { type: String(loader.type), version: loader.version ? String(loader.version) : null } : null;

    let instance = id && this.getInstance(id);
    if (instance) {
      Object.assign(instance, { name, version, versionType: versionType || instance.versionType, loader });
      if (modpack !== undefined) instance.modpack = modpack;
    } else {
      instance = {
        id: crypto.randomUUID(), name, version, versionType: versionType || "release",
        loader, modpack: modpack || null, createdAt: Date.now(), lastPlayed: null
      };
      this.data.instances.push(instance);
      this.data.selectedId = instance.id;
    }
    this.save();
    return this.snapshot();
  }

  /** Internal updates (modpack bookkeeping); not exposed to the UI directly. */
  patchInstance(id, patch) {
    const instance = this.getInstance(id);
    if (!instance) throw new Error("That instance no longer exists.");
    Object.assign(instance, patch);
    this.save();
    return instance;
  }

  deleteInstance(id) {
    this.data.instances = this.data.instances.filter(i => i.id !== id);
    if (this.data.selectedId === id) this.data.selectedId = this.data.instances[0]?.id ?? null;
    this.save();
    return this.snapshot();
  }

  select(id) {
    if (this.getInstance(id)) this.data.selectedId = id;
    this.save();
    return this.snapshot();
  }

  markPlayed(id) {
    const instance = this.getInstance(id);
    if (instance) { instance.lastPlayed = Date.now(); this.save(); }
  }
}

module.exports = { Store };
