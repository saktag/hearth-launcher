// Accounts: up to MAX_ACCOUNTS, Microsoft (online) and offline ones mixed.
// Microsoft passwords are only ever typed into Microsoft's own window; refresh tokens are stored
// encrypted with the OS keychain (Electron safeStorage). Offline accounts are just a name.
//
// Offline play is only unlocked while a Microsoft account that owns Minecraft: Java Edition
// is in the list, the same rule other well-known launchers use, so Hearth can't be used to play
// a game nobody bought.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { safeStorage } = require("electron");
const { Auth } = require("msmc");

const MAX_ACCOUNTS = 5;
const NAME_RULE = /^[A-Za-z0-9_]{3,16}$/; // Minecraft's own username rule

/** The UUID Minecraft itself uses for an offline player: v3 of "OfflinePlayer:<name>". */
function offlineUuid(name) {
  const hash = crypto.createHash("md5").update(`OfflinePlayer:${name}`).digest();
  hash[6] = (hash[6] & 0x0f) | 0x30;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

class Accounts {
  /** dir: folder for accounts.json and the encrypted tokens. legacyToken: the old single-account file. */
  constructor(dir, legacyToken) {
    this.dir = dir;
    this.file = path.join(dir, "accounts.json");
    this.sessions = new Map(); // id -> signed-in MSMC Xbox object (this run only)
    this.data = { active: null, accounts: [] };
    try { this.data = { ...this.data, ...JSON.parse(fs.readFileSync(this.file, "utf8")) }; } catch { /* first run */ }
    this.legacyToken = legacyToken;
  }

  save() {
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }

  tokenFile(id) {
    return path.join(this.dir, `${id.replace(/[^\w-]/g, "")}.dat`);
  }

  /** What the UI shows. */
  summary() {
    return {
      accounts: this.data.accounts.map(({ id, type, name, demo }) => ({ id, type, name, demo: Boolean(demo) })),
      active: this.active()?.id || null,
      max: MAX_ACCOUNTS,
      offlineAllowed: this.offlineAllowed()
    };
  }

  active() {
    return this.data.accounts.find(a => a.id === this.data.active) || this.data.accounts[0] || null;
  }

  offlineAllowed() {
    return this.data.accounts.some(a => a.type === "microsoft" && a.ownsJava);
  }

  /** Moves the single account from older Hearth versions into the list (once). */
  async migrate() {
    if (!this.legacyToken || !fs.existsSync(this.legacyToken) || this.data.accounts.length) return;
    try {
      if (!safeStorage.isEncryptionAvailable()) return;
      const token = safeStorage.decryptString(fs.readFileSync(this.legacyToken));
      await this.#addMicrosoft(await new Auth("select_account").refresh(token));
      fs.rmSync(this.legacyToken, { force: true }); // only once it's safely in the new list
    } catch { /* offline or expired: try again next start, or the player adds the account again */ }
  }

  select(id) {
    if (!this.data.accounts.some(a => a.id === id)) throw new Error("That account isn't in the list.");
    this.data.active = id;
    this.save();
  }

  remove(id) {
    this.data.accounts = this.data.accounts.filter(a => a.id !== id);
    this.sessions.delete(id);
    fs.rmSync(this.tokenFile(id), { force: true });
    // Offline accounts only stay while an owning Microsoft account is present.
    if (!this.offlineAllowed()) this.data.accounts = this.data.accounts.filter(a => a.type !== "offline");
    if (!this.data.accounts.some(a => a.id === this.data.active)) this.data.active = this.data.accounts[0]?.id || null;
    this.save();
  }

  #checkRoom(replacingId) {
    const others = this.data.accounts.filter(a => a.id !== replacingId);
    if (others.length >= MAX_ACCOUNTS) throw new Error(`You can have up to ${MAX_ACCOUNTS} accounts. Remove one first.`);
  }

  async addMicrosoft() {
    if (this.data.accounts.length >= MAX_ACCOUNTS) throw new Error(`You can have up to ${MAX_ACCOUNTS} accounts. Remove one first.`);
    const xbox = await new Auth("select_account").launch("electron", { width: 520, height: 720, resizable: true });
    return this.#addMicrosoft(xbox);
  }

  async #addMicrosoft(xbox) {
    const minecraft = await xbox.getMinecraft();
    const entitlements = await minecraft.entitlements();
    const ownsJava = entitlements.includes("game_minecraft") || entitlements.includes("product_minecraft");
    if (!ownsJava && !minecraft.isDemo()) throw new Error("This Microsoft account doesn't own Minecraft: Java Edition.");
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("Secure credential storage isn't available on this computer, so sign-in can't be saved safely.");
    }
    const id = `ms-${minecraft.profile.id}`;
    this.#checkRoom(id);
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this.tokenFile(id), safeStorage.encryptString(xbox.save()));
    const entry = { id, type: "microsoft", name: minecraft.profile.name, uuid: minecraft.profile.id, ownsJava: ownsJava && !minecraft.isDemo(), demo: minecraft.isDemo() };
    this.data.accounts = [...this.data.accounts.filter(a => a.id !== id), entry];
    this.data.active = id;
    this.sessions.set(id, xbox);
    this.save();
    return entry;
  }

  addOffline(name) {
    name = String(name || "").trim();
    if (!this.offlineAllowed()) {
      throw new Error("Offline accounts unlock after you add a Microsoft account that owns Minecraft: Java Edition.");
    }
    if (!NAME_RULE.test(name)) throw new Error("Use 3–16 letters, numbers or underscores (Minecraft's name rule).");
    const id = `off-${name.toLowerCase()}`;
    if (this.data.accounts.some(a => a.id === id)) throw new Error(`There's already an offline account called ${name}.`);
    this.#checkRoom(null);
    const entry = { id, type: "offline", name, uuid: offlineUuid(name) };
    this.data.accounts.push(entry);
    this.data.active = id;
    this.save();
    return entry;
  }

  /** Login data for minecraft-launcher-core, for the active account. */
  async mclcAuth() {
    const account = this.active();
    if (!account) throw new Error("Add an account first.");
    if (account.type === "offline") {
      if (!this.offlineAllowed()) throw new Error("Offline accounts need a Microsoft account that owns Minecraft in your list.");
      const uuid = account.uuid.replace(/-/g, "");
      return { access_token: uuid, client_token: uuid, uuid, name: account.name, user_properties: "{}", meta: { type: "legacy", demo: false } };
    }
    let xbox = this.sessions.get(account.id);
    if (!xbox) {
      if (!fs.existsSync(this.tokenFile(account.id))) throw new Error(`Sign in to ${account.name} again.`);
      const token = safeStorage.decryptString(fs.readFileSync(this.tokenFile(account.id)));
      xbox = await new Auth("select_account").refresh(token);
      fs.writeFileSync(this.tokenFile(account.id), safeStorage.encryptString(xbox.save()));
      this.sessions.set(account.id, xbox);
    }
    return (await xbox.getMinecraft()).mclc();
  }
}

module.exports = { Accounts, MAX_ACCOUNTS, offlineUuid };
