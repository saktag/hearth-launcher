const { app, BrowserWindow, ipcMain, shell, dialog, clipboard, Notification } = require("electron");
const path = require("path");
const os = require("os");
const fs = require("fs");
const { Store } = require("./lib/store");
const { Accounts } = require("./lib/account");
const versions = require("./lib/versions");
const { launchGame } = require("./lib/game");
const { stopGame } = require("./lib/stop");
const loaders = require("./lib/loaders");
const modrinth = require("./lib/modrinth");
const mods = require("./lib/mods");
const modpacks = require("./lib/modpacks");
const files = require("./lib/files");
const recent = require("./lib/recent");
const snapshots = require("./lib/snapshots");
const bedrock = require("./lib/bedrock");
const content = require("./lib/content");
const perf = require("./lib/perf");
const friends = require("./lib/friends");
const { Presence, readGameLine, publicServerName } = require("./lib/discord");
const { Updates } = require("./lib/updates");
const DISCORD_CLIENT_ID = require("./package.json").hearth?.discordClientId || "";

const paths = {
  root: () => path.join(app.getPath("userData"), "minecraft"),
  store: () => path.join(app.getPath("userData"), "launcher.json"),
  token: () => path.join(app.getPath("userData"), "account.dat"),
  instance: id => path.join(app.getPath("userData"), "minecraft", "instances", id)
};

// Keep using the data folder from when the app was called "Agent Launcher",
// so existing instances, settings and the Microsoft sign-in carry over.
app.setName("Hearth");
{
  const legacy = path.join(app.getPath("appData"), "agent-launcher");
  app.setPath("userData", fs.existsSync(legacy) ? legacy : path.join(app.getPath("appData"), "hearth"));
}

let win;
let store;
let account;
let presence; // Discord status
let game = null; // { instanceId, child }

const send = (channel, payload) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
};
// Everything shown in the Console also goes to hearth.log in the data folder, so testers can send it.
const logFile = () => path.join(app.getPath("userData"), "hearth.log");
function writeLog(line) {
  try {
    const file = logFile();
    if (fs.existsSync(file) && fs.statSync(file).size > 2 * 1024 * 1024) fs.renameSync(file, `${file}.old`);
    fs.appendFileSync(file, `[${new Date().toISOString()}] ${line}\n`);
  } catch { /* logging must never break the app */ }
}
const log = line => { writeLog(line); send("launcher:log", line); };

// Crashes: write them down and tell the player where the log is.
function crashed(kind, error) {
  const text = `${kind}: ${error?.stack || error}`;
  writeLog(text);
  if (app.isReady()) dialog.showErrorBox("Hearth hit an error", `${error?.message || error}\n\nDetails were saved to:\n${logFile()}\n\nSend that file to whoever is helping you.`);
}
process.on("uncaughtException", e => crashed("Crash", e));
process.on("unhandledRejection", e => crashed("Unhandled error", e));
const fail = error => ({ ok: false, error: error?.message || String(error) });

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#110d0b",
    title: "Hearth",
    icon: path.join(__dirname, "resources", "icon.png"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.loadFile(path.join(__dirname, "src", "index.html"));
}

// ---- App / data -----------------------------------------------------------

let updates;
ipcMain.handle("updates:check", async () => {
  try { return { ok: true, ...(await updates.check()) }; } catch (e) { writeLog(`Update check: ${e.message}`); return { ok: false, error: e.message }; }
});
ipcMain.handle("updates:install", async () => {
  if (game) return { ok: false, error: "Close Minecraft first, then update." };
  try {
    await updates.install(pct => send("updates:progress", pct));
    setTimeout(() => app.quit(), 500); // the new version starts by itself
    return { ok: true };
  } catch (e) { writeLog(`Update failed: ${e.message}`); return { ok: false, error: e.message }; }
});
ipcMain.handle("updates:open", (_e, url) => {
  if (/^https:\/\/github\.com\/saktag\/hearth\//.test(String(url))) shell.openExternal(url);
});

ipcMain.handle("app:open-log", async () => {
  if (!fs.existsSync(logFile())) writeLog("Log opened.");
  return { ok: !(await shell.openPath(logFile())) };
});
ipcMain.handle("app:info", () => ({
  version: app.getVersion(),
  totalMemoryGb: Math.floor(os.totalmem() / 1024 ** 3),
  gameRoot: paths.root()
}));

ipcMain.handle("store:get", () => ({ ...store.snapshot(), running: game?.instanceId ?? null, stopping: Boolean(game?.stopping) }));
ipcMain.handle("settings:save", (_e, patch) => {
  const state = store.updateSettings(patch);
  if ("discordStatus" in patch || "discordShowServer" in patch) {
    presence?.setEnabled(state.settings.discordStatus);
    refreshPresence();
  }
  return state;
});
ipcMain.handle("instances:save", (_e, instance) => {
  // The UI may change name/version/loader; modpack bookkeeping stays in the main process.
  try { return { ok: true, state: store.upsertInstance({ ...instance, modpack: undefined }) }; } catch (e) { return fail(e); }
});
ipcMain.handle("instances:delete", (_e, id) => store.deleteInstance(id));
ipcMain.handle("instances:select", (_e, id) => store.select(id));
ipcMain.handle("instances:open-folder", (_e, id) => {
  const dir = id ? path.join(paths.root(), "instances", id) : paths.root();
  fs.mkdirSync(dir, { recursive: true });
  return shell.openPath(dir);
});

ipcMain.handle("versions:list", async (_e, force) => {
  try { return { ok: true, ...(await versions.listVersions(paths.root(), force)) }; } catch (e) { return fail(e); }
});

ipcMain.handle("loaders:versions", async (_e, loader, mc) => {
  try { return { ok: true, versions: await loaders.listLoaderVersions(loader, mc) }; } catch (e) { return fail(e); }
});

// ---- Mods & modpacks -------------------------------------------------------

let busy = null; // one install/update task at a time

/** Runs a mod/modpack task with a progress label, refusing while the instance is playing. */
async function task(label, instanceId, fn) {
  if (busy) return fail(`Please wait — ${busy.toLowerCase()} is still running.`);
  if (instanceId && game?.instanceId === instanceId) return fail("Close Minecraft before changing this instance's mods.");
  busy = label;
  send("launcher:progress", { label });
  try {
    return { ok: true, ...(await fn()) };
  } catch (e) {
    log(`${label} failed: ${e.message}`);
    return fail(e);
  } finally {
    busy = null;
    send("launcher:progress", null);
  }
}

function moddable(id) {
  const instance = store.getInstance(id);
  if (!instance) throw new Error("That instance no longer exists.");
  if (!instance.loader?.type) throw new Error("This instance has no mods yet. Install a mod and its loader is set up automatically.");
  return { instance, dir: paths.instance(id), target: { mc: instance.version, loader: instance.loader.type } };
}

ipcMain.handle("modrinth:search", async (_e, params) => {
  try { return { ok: true, ...(await modrinth.search(params || {})) }; } catch (e) { return fail(e); }
});

ipcMain.handle("mods:list", async (_e, id) => {
  try { return { ok: true, mods: await mods.listMods(paths.instance(id)) }; } catch (e) { return fail(e); }
});

/** Sets an instance's loader (latest stable version is picked at launch) and logs it. */
function setLoader(id, type) {
  store.patchInstance(id, { loader: { type, version: null } });
  log(`Mod loader set to ${loaders.LOADERS[type]} automatically.`);
}

ipcMain.handle("mods:install", (_e, id, projectId) => task("Installing mod", id, () => installModFor(id, projectId)));

/** Installs a Modrinth project as a mod, choosing the loader automatically. */
async function installModFor(id, projectId) {
  const instance = store.getInstance(id);
  if (!instance) throw new Error("That instance no longer exists.");
  const dir = paths.instance(id);
  const current = instance.loader?.type || null;
  // The loader may change only while nothing depends on it: no mods yet and not a modpack.
  const canSwitch = !current || (!instance.modpack && mods.countFiles(dir) === 0);
  const loader = await mods.chooseLoader(projectId, instance.version, current, canSwitch);
  const installed = await mods.installProject(dir, { mc: instance.version, loader }, projectId, log);
  if (loader !== current) setLoader(id, loader);
  if (installed.length) log(`Installed ${installed.join(", ")}`);
  return { installed, loader, loaderChanged: loader !== current, state: store.snapshot() };
}

ipcMain.handle("mods:set-enabled", (_e, id, file, enabled) => task("Updating mod", id, async () => {
  mods.setEnabled(paths.instance(id), file, enabled);
}));

ipcMain.handle("mods:remove", (_e, id, file) => task("Removing mod", id, async () => {
  mods.remove(paths.instance(id), file);
}));

ipcMain.handle("mods:add-files", async (_e, id) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: "Add mod files", properties: ["openFile", "multiSelections"], filters: [{ name: "Mods", extensions: ["jar"] }]
  });
  if (canceled) return { ok: true, added: [] };
  return task("Adding mods", id, async () => {
    const instance = store.getInstance(id);
    if (!instance) throw new Error("That instance no longer exists.");
    let loaderChanged = false;
    if (!instance.loader?.type) {
      const loader = await mods.detectLoaderForFiles(filePaths, instance.version);
      if (loader) { setLoader(id, loader); loaderChanged = true; }
    }
    const added = mods.addFiles(paths.instance(id), filePaths);
    return { added, loaderChanged, loader: store.getInstance(id).loader?.type || null, state: store.snapshot() };
  });
});

ipcMain.handle("mods:check-updates", (_e, id) => task("Checking for mod updates", null, async () => {
  const { dir, target } = moddable(id);
  return { updates: await mods.checkUpdates(dir, target) };
}));

/** Saves the instance's mods and settings before a risky change, so it can be rolled back. */
function autoSnapshot(id, label) {
  const instance = store.getInstance(id);
  if (!instance) return null;
  const meta = snapshots.create(paths.root(), instance, paths.instance(id), { label, auto: true });
  log(`Snapshot saved: ${label}`);
  return meta;
}

/** A modpack remembers which mod files it owns (for pack updates); keep that list right after renames. */
function trackRenames(id, renamed) {
  const instance = store.getInstance(id);
  if (!instance?.modpack?.files || !renamed.length) return;
  const map = new Map(renamed.map(r => [`mods/${r.from}`, `mods/${r.to}`]));
  store.patchInstance(id, { modpack: { ...instance.modpack, files: instance.modpack.files.map(f => map.get(f) || f) } });
}

ipcMain.handle("mods:update", (_e, id, updates) => task("Updating mods", id, async () => {
  const { dir } = moddable(id);
  autoSnapshot(id, `Before updating ${updates.length} mod${updates.length === 1 ? "" : "s"}`);
  trackRenames(id, await mods.applyUpdates(dir, updates, log));
  log(`Updated ${updates.length} mod${updates.length === 1 ? "" : "s"}.`);
}));

// One click: find every outdated mod and update it.
ipcMain.handle("mods:update-all", (_e, id) => task("Updating mods", id, async () => {
  const { dir, target } = moddable(id);
  const updates = await mods.checkUpdates(dir, target);
  if (!updates.length) return { updated: [] };
  send("launcher:progress", { label: `Updating ${updates.length} mod${updates.length === 1 ? "" : "s"}` });
  autoSnapshot(id, `Before updating ${updates.length} mod${updates.length === 1 ? "" : "s"}`);
  trackRenames(id, await mods.applyUpdates(dir, updates, log));
  log(`Updated ${updates.map(u => `${u.title} ${u.from || ""} → ${u.to}`).join(", ")}`);
  return { updated: updates };
}));

ipcMain.handle("mods:tune-up", (_e, id) => task("Tune-up", id, async () => {
  const { dir, target } = moddable(id);
  const snapshot = autoSnapshot(id, "Before Tune-up");
  const report = await mods.tuneUp(dir, target, log);
  trackRenames(id, report.renamed);
  const changed = report.updated.length + report.added.length;
  // Nothing changed: the snapshot is an exact copy, so don't keep it.
  if (!changed) snapshots.remove(paths.root(), id, snapshot.id);
  log(`Tune-up done: ${report.updated.length} updated, ${report.added.length} added, ${report.conflicts.length} conflicts, ${report.duplicates.length} duplicates.`);
  return { report, snapshotKept: changed > 0 };
}));

// ---- Play with friends ----------------------------------------------------------

/** Adds the e4mc mod (it gives "Open to LAN" worlds a public address). Returns the new loader if it changed. */
ipcMain.handle("friends:prepare-host", (_e, id) => task("Getting ready to host", id, async () => {
  const instance = store.getInstance(id);
  if (!instance) throw new Error("That instance no longer exists.");
  const before = instance.loader?.type || null;
  const project = await modrinth.getProject(friends.E4MC);
  if (!project) throw new Error("Couldn't reach Modrinth. Check your internet and try again.");
  try {
    await installModFor(id, project.id);
  } catch (e) {
    if (/has no version|isn't a mod this launcher can load/.test(e.message)) {
      throw new Error(`Hosting for friends works on Minecraft 1.18 and newer. This instance is ${instance.version}.`);
    }
    throw e;
  }
  const loader = store.getInstance(id).loader?.type || null;
  return { loaderChanged: loader !== before ? loader : null, state: store.snapshot() };
}));

function shareWorld(address) {
  if (game.share?.address === address) return;
  const instance = store.getInstance(game.instanceId);
  const invite = friends.inviteText({ address, version: instance?.version, loader: instance?.loader?.type ? loaders.LOADERS[instance.loader.type] : null });
  game.share = { address, invite };
  log(`Friends can join at ${address}`);
  send("friends:share", game.share);
  refreshPresence();
  // The player is in the game, not looking at Hearth: copy the invite and say so.
  clipboard.writeText(invite);
  if (Notification.isSupported()) {
    new Notification({ title: "Your world is open to friends", body: `Invite copied. Paste it to your friends.\n${address}` }).show();
  }
}

ipcMain.handle("friends:current", () => game?.share || null);
ipcMain.handle("friends:copy", () => {
  if (!game?.share) return { ok: false };
  clipboard.writeText(game.share.invite);
  return { ok: true };
});
ipcMain.handle("friends:parse", (_e, text) => friends.parseInvite(text));

// ---- Low-end PC mode (Boost) -----------------------------------------------------

ipcMain.handle("perf:detect", async () => {
  try { return { ok: true, pc: await perf.detect(app) }; } catch (e) { return fail(e); }
});

// One click: FPS mods, lighter video settings for this PC, and the right memory. Snapshot first.
ipcMain.handle("perf:boost", (_e, id) => task("Boosting FPS", id, async () => {
  const instance = store.getInstance(id);
  if (!instance) throw new Error("That instance no longer exists.");
  const pc = await perf.detect(app);
  const dir = paths.instance(id);
  fs.mkdirSync(dir, { recursive: true });
  const snapshot = autoSnapshot(id, "Before Boost");

  const hadLoader = Boolean(instance.loader?.type);
  const { added, skipped, offline } = await perf.addFpsMods(dir, { hadLoader }, async slug => {
    send("launcher:progress", { label: `Boost: adding ${slug}` });
    const project = await modrinth.getProject(slug);
    if (!project) throw new Error("not on Modrinth");
    return (await installModFor(id, project.id)).installed;
  }, log);

  const video = perf.applyVideo(dir, pc.tier);
  const memoryGb = perf.recommendMemory(pc.ramGb, mods.countFiles(dir));
  const loader = store.getInstance(id).loader?.type || null;
  const before = instance.boost || { added: [], video: [] }; // "Boost again" adds to what earlier boosts did
  const merge = (a, b) => [...new Set([...a, ...b])];
  store.patchInstance(id, { memoryGb, boost: { at: Date.now(), tier: pc.tier, added: merge(before.added, added), video: merge(before.video, video), memoryGb } });

  const changed = added.length || video.length;
  if (!changed && snapshot) snapshots.remove(paths.root(), id, snapshot.id);
  log(`Boost (${pc.label}): added ${added.join(", ") || "no mods"}; ${video.join(", ") || "video settings already light"}; memory ${memoryGb} GB.`);
  return { added, skipped, offline, video, memoryGb, loader, loaderChanged: loader !== (instance.loader?.type || null), snapshotKept: Boolean(changed), pc, state: store.snapshot() };
}));

// ---- Snapshots -------------------------------------------------------------------

ipcMain.handle("snapshots:list", (_e, id) => {
  try { return { ok: true, snapshots: snapshots.list(paths.root(), id) }; } catch (e) { return fail(e); }
});
ipcMain.handle("snapshots:create", (_e, id, label) => task("Saving snapshot", id, async () => {
  const instance = store.getInstance(id);
  if (!instance) throw new Error("That instance no longer exists.");
  return { snapshot: snapshots.create(paths.root(), instance, paths.instance(id), { label: String(label || "").trim().slice(0, 60) || "Manual snapshot" }) };
}));
ipcMain.handle("snapshots:restore", (_e, id, snapshotId) => task("Rolling back", id, async () => {
  if (!store.getInstance(id)) throw new Error("That instance no longer exists.");
  autoSnapshot(id, "Before rollback"); // so a rollback can itself be undone
  const meta = snapshots.restore(paths.root(), id, snapshotId, paths.instance(id));
  store.patchInstance(id, meta.instance);
  log(`Rolled back to "${meta.label}" (${new Date(meta.created).toLocaleString()}).`);
  return { state: store.snapshot() };
}));
ipcMain.handle("snapshots:delete", (_e, id, snapshotId) => {
  try { snapshots.remove(paths.root(), id, snapshotId); return { ok: true }; } catch (e) { return fail(e); }
});

// ---- Instance page: status, files, worlds, logs ------------------------------------

ipcMain.handle("instances:status", async (_e, id) => {
  const instance = store.getInstance(id);
  if (!instance) return fail(new Error("That instance no longer exists."));
  const dir = paths.instance(id);
  let java = null;
  try { java = (await versions.getVersionJson(paths.root(), instance.version)).javaVersion?.majorVersion || 8; } catch { /* offline */ }
  let worlds = 0;
  try { worlds = files.listWorlds(dir).length; } catch { /* none */ }
  return {
    ok: true,
    java,
    mods: fs.existsSync(path.join(dir, "mods")) ? mods.countFiles(dir) : 0,
    worlds,
    playTimeMs: instance.playTimeMs || 0,
    snapshots: snapshots.list(paths.root(), id)
  };
});

ipcMain.handle("files:list", (_e, id, rel) => {
  try { return { ok: true, entries: files.listDir(paths.instance(id), rel || "") }; } catch (e) { return fail(e); }
});
ipcMain.handle("files:open", async (_e, id, rel) => {
  try {
    const target = files.inside(paths.instance(id), rel || "");
    fs.mkdirSync(paths.instance(id), { recursive: true });
    const error = await shell.openPath(target);
    return error ? fail(new Error(error)) : { ok: true };
  } catch (e) { return fail(e); }
});
ipcMain.handle("recent:list", () => {
  try { return { ok: true, items: recent.listRecent(path.join(paths.root(), "instances"), store.snapshot().instances) }; } catch (e) { return fail(e); }
});
ipcMain.handle("worlds:list", (_e, id) => {
  try { return { ok: true, worlds: files.listWorlds(paths.instance(id)) }; } catch (e) { return fail(e); }
});
ipcMain.handle("logs:latest", (_e, id) => {
  try { return { ok: true, ...files.readLatestLog(paths.instance(id)) }; } catch (e) { return fail(e); }
});

/** Creates a new instance from a .mrpack file. */
async function installPackFile(file, source = {}) {
  const pack = modpacks.readPack(file);
  const state = store.upsertInstance({
    name: source.title || pack.name || "Modpack",
    version: pack.mc,
    versionType: "release",
    loader: pack.loader
  });
  const id = state.selectedId;
  log(`Installing ${pack.name} ${pack.versionNumber || ""} (Minecraft ${pack.mc}${pack.loader ? `, ${pack.loader.type} ${pack.loader.version}` : ""})`);
  const files = await modpacks.applyPack(paths.instance(id), pack, [], { log, progress: p => send("launcher:progress", p) });
  store.patchInstance(id, {
    modpack: source.projectId
      ? { projectId: source.projectId, versionId: source.versionId, versionNumber: pack.versionNumber, iconUrl: source.iconUrl || null, files }
      : { projectId: null, versionId: null, versionNumber: pack.versionNumber, iconUrl: null, files }
  });
  log(`${pack.name} is ready.`);
  return { state: store.snapshot() };
}

ipcMain.handle("modpacks:install", (_e, projectId) => task("Installing modpack", null, async () => {
  const project = await modrinth.getProject(projectId);
  const versions = await modrinth.getProjectVersions(projectId);
  if (!versions?.length) throw new Error("This modpack has no downloadable versions.");
  const { file, version } = await modpacks.downloadPackVersion(path.join(paths.root(), "cache"), versions[0].id);
  return installPackFile(file, { projectId, versionId: version.id, title: project.title, iconUrl: project.icon_url });
}));

ipcMain.handle("modpacks:import", async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: "Import a Modrinth modpack", properties: ["openFile"], filters: [{ name: "Modpack", extensions: ["mrpack", "zip"] }]
  });
  if (canceled || !filePaths[0]) return { ok: true, canceled: true };
  return task("Importing modpack", null, () => installPackFile(filePaths[0]));
});

ipcMain.handle("instances:export", async (_e, id) => {
  const instance = store.getInstance(id);
  if (!instance) return fail(new Error("That instance no longer exists."));
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: "Export instance as a pack",
    defaultPath: path.join(app.getPath("documents"), `${instance.name.replace(/[\\/:*?"<>|]/g, "_")}.mrpack`),
    filters: [{ name: "Modrinth modpack", extensions: ["mrpack"] }]
  });
  if (canceled || !filePath) return { ok: true, canceled: true };
  return task("Exporting instance", null, async () => {
    let loaderVersion = instance.loader?.version || null;
    if (instance.loader?.type && !loaderVersion) {
      // "Automatic" loaders store no version; write the one a launch would use.
      loaderVersion = loaders.pickDefault(await loaders.listLoaderVersions(instance.loader.type, instance.version));
    }
    const summary = await modpacks.exportPack(paths.instance(id), instance, loaderVersion, filePath);
    log(`Exported ${instance.name} to ${filePath} (${summary.linked} mods from Modrinth, ${summary.bundled} files bundled).`);
    return { file: filePath, ...summary };
  });
});

ipcMain.handle("modpacks:check-update", (_e, id) => task("Checking for modpack update", null, async () => {
  const instance = store.getInstance(id);
  if (!instance?.modpack?.projectId) throw new Error("This instance wasn't installed from Modrinth, so it can't be updated automatically.");
  return { update: await modpacks.checkUpdate(instance.modpack, instance.version) };
}));

ipcMain.handle("modpacks:update", (_e, id) => task("Updating modpack", id, async () => {
  const instance = store.getInstance(id);
  if (!instance?.modpack?.projectId) throw new Error("This instance wasn't installed from Modrinth.");
  const update = await modpacks.checkUpdate(instance.modpack, instance.version);
  if (!update) return { state: store.snapshot(), upToDate: true };

  const { file } = await modpacks.downloadPackVersion(path.join(paths.root(), "cache"), update.versionId);
  const pack = modpacks.readPack(file);
  autoSnapshot(id, `Before modpack update to ${pack.versionNumber}`);
  log(`Updating ${instance.name} ${instance.modpack.versionNumber || ""} → ${pack.versionNumber}`);
  const files = await modpacks.applyPack(paths.instance(id), pack, instance.modpack.files, { log, progress: p => send("launcher:progress", p) });
  store.patchInstance(id, {
    version: pack.mc,
    loader: pack.loader,
    modpack: { ...instance.modpack, versionId: update.versionId, versionNumber: pack.versionNumber, files }
  });
  log(`${instance.name} updated to ${pack.versionNumber}.`);
  return { state: store.snapshot() };
}));

// ---- Account ---------------------------------------------------------------

let migrated = null;
ipcMain.handle("accounts:list", async () => {
  migrated ||= account.migrate().catch(e => log(`Old sign-in couldn't be moved over: ${e.message}`));
  await migrated;
  return { ok: true, ...account.summary() };
});
ipcMain.handle("accounts:add-microsoft", async () => {
  try { const added = await account.addMicrosoft(); log(`Added Microsoft account ${added.name}.`); return { ok: true, ...account.summary() }; } catch (e) { return fail(e); }
});
ipcMain.handle("accounts:add-offline", (_e, name) => {
  try { const added = account.addOffline(name); log(`Added offline account ${added.name}.`); return { ok: true, ...account.summary() }; } catch (e) { return fail(e); }
});
ipcMain.handle("accounts:select", (_e, id) => {
  try { account.select(id); return { ok: true, ...account.summary() }; } catch (e) { return fail(e); }
});
ipcMain.handle("accounts:remove", (_e, id) => {
  try { account.remove(id); return { ok: true, ...account.summary() }; } catch (e) { return fail(e); }
});

// ---- Launch ----------------------------------------------------------------

ipcMain.handle("game:launch", async (_e, instanceId, opts = {}) => {
  if (game) return fail("Minecraft is already running.");
  if (busy) return fail(`Please wait — ${busy.toLowerCase()} is still running.`);
  const instance = store.getInstance(instanceId);
  if (!instance) return fail("That instance no longer exists.");

  const { settings } = store.snapshot();
  game = { instanceId, child: null, started: 0 };
  send("launcher:state", { running: instanceId });
  log(`— Launching ${instance.name} (Minecraft ${instance.version}) —`);

  try {
    const child = await launchGame({
      root: paths.root(),
      instance,
      settings,
      join: opts.join ? friends.parseInvite(opts.join) : null,
      world: typeof opts.world === "string" ? opts.world : null,
      auth: await account.mclcAuth(),
      cancelled: () => Boolean(game?.stopping),
      on: {
        log: line => { log(line); watchGameLine(line); },
        progress: p => send("launcher:progress", p),
        exit: code => {
          if (!game?.child) return; // launch failed before the game started; handled below
          addPlayTime(game.instanceId, Date.now() - game.started);
          if (game.share) send("friends:share", null);
          const stopped = Boolean(game.stopping);
          game = null;
          refreshPresence();
          send("launcher:state", { running: null, exitCode: code, stopped });
          if (win && !win.isDestroyed() && !win.isVisible()) win.show();
        }
      }
    });
    game.child = child;
    game.started = Date.now();
    game.where = { where: "menu" };
    refreshPresence();
    store.markPlayed(instanceId);
    send("launcher:progress", null);
    log(`Minecraft started (PID ${child.pid}).`);
    if (game.stopping) endGame(); // Stop was pressed while files were still being prepared
    else if (settings.closeOnLaunch) win.hide();
    return { ok: true };
  } catch (e) {
    const stopped = Boolean(game?.stopping);
    game = null;
    send("launcher:progress", null);
    send("launcher:state", { running: null, stopped });
    if (stopped) { log("Launch stopped."); return { ok: false, stopped: true }; }
    log(`Launch failed: ${e.message}`);
    return fail(e);
  }
});

const PLAYING_MS = 60000;

function endGame() {
  // Someone who was playing may have a big world to save, so give that longer before forcing.
  const waitMs = Date.now() - game.started > PLAYING_MS ? 30000 : 10000;
  stopGame(game.child, { waitMs }).then(how => log(how === "forced" ? "Minecraft was stuck, so it was forced closed." : "Minecraft was stopped."));
}

ipcMain.handle("game:stop", (_e, confirmed) => {
  if (!game || game.stopping) return { ok: true };
  if (!confirmed && game.started && Date.now() - game.started > PLAYING_MS) return { ok: false, confirm: true };
  game.stopping = true;
  log("Stopping Minecraft…");
  send("launcher:state", { running: game.instanceId });
  if (game.child) endGame();
  return { ok: true };
});

// ---- Shaders, resource packs, datapacks -------------------------------------------

/**
 * Shaders need the Iris mod (which needs Sodium). Installs them if missing, picking the
 * loader automatically like any other mod. Returns the loader if it changed.
 */
async function ensureIris(id) {
  const instance = store.getInstance(id);
  const dir = paths.instance(id);
  const current = instance.loader?.type || null;
  const canSwitch = !current || (!instance.modpack && mods.countFiles(dir) === 0);
  const loader = await mods.chooseLoader("iris", instance.version, current, canSwitch);
  const added = await mods.installProject(dir, { mc: instance.version, loader }, "iris", log);
  if (added.length) log(`Installed ${added.join(", ")} so shaders can run.`);
  if (loader !== current) { setLoader(id, loader); return loader; }
  return null;
}

ipcMain.handle("content:list", async (_e, id, kind, world) => {
  try {
    const dir = paths.instance(id);
    return { ok: true, items: await content.list(dir, kind, world), active: kind === "shader" ? content.activeShader(dir) : null, worlds: content.worlds(dir) };
  } catch (e) { return fail(e); }
});
ipcMain.handle("content:install", (_e, id, kind, projectId, world) => task(`Installing ${content.KINDS[kind]?.label || "content"}`, id, async () => {
  const instance = store.getInstance(id);
  if (!instance) throw new Error("That instance no longer exists.");
  // A datapack for "every world" is installed as its mod version (works for new worlds too).
  if (kind === "datapack" && world === "*") {
    const r = await installModFor(id, projectId);
    return { title: r.installed.join(", ") || "Datapack", asMod: true, loaderChanged: r.loaderChanged ? r.loader : null, state: r.state };
  }
  let loaderChanged = null;
  if (kind === "shader") loaderChanged = await ensureIris(id);
  const result = await content.install(paths.instance(id), kind, projectId, { mc: instance.version, world }, log);
  if (kind === "shader") content.useShader(paths.instance(id), result.file); // a new shader is switched on right away
  log(`Installed ${result.title}.`);
  return { ...result, loaderChanged, state: store.snapshot() };
}));
ipcMain.handle("content:remove", (_e, id, kind, file, world) => task("Removing", id, async () => {
  const dir = paths.instance(id);
  if (kind === "shader" && content.activeShader(dir) === file) content.useShader(dir, null);
  content.remove(dir, kind, file, world);
}));
ipcMain.handle("content:use-shader", (_e, id, file) => task("Switching shader", id, async () => {
  content.useShader(paths.instance(id), file || null);
}));

// ---- Bedrock ---------------------------------------------------------------------

const bedrockPlace = () => bedrock.locate(store.snapshot().settings.bedrockDir);
const bedrockBackups = () => path.join(paths.root(), "bedrock-backups");

/** World changes while Bedrock is open can corrupt the world, so refuse them. */
async function bedrockClosed() {
  if (await bedrock.isRunning()) throw new Error("Close Minecraft Bedrock first — changing a world while it's open can damage it.");
}

ipcMain.handle("bedrock:status", async () => {
  try {
    const place = bedrockPlace();
    const launcher = await bedrock.findLauncher();
    return { ok: true, platform: process.platform, installed: Boolean(launcher), place, running: await bedrock.isRunning() };
  } catch (e) { return fail(e); }
});
ipcMain.handle("bedrock:launch", async () => {
  try {
    await bedrock.launch(url => shell.openExternal(url));
    log("Starting Minecraft Bedrock…");
    setTimeout(watchBedrock, 20000); // give it time to start before checking
    return { ok: true };
  } catch (e) { return fail(e); }
});
ipcMain.handle("bedrock:worlds", () => {
  try { return { ok: true, worlds: bedrock.listWorlds(bedrockPlace().worldRoots) }; } catch (e) { return fail(e); }
});
ipcMain.handle("bedrock:backups", (_e, dir) => {
  try { return { ok: true, backups: bedrock.listBackups(bedrockBackups(), bedrock.checkWorld(bedrockPlace().worldRoots, dir)) }; } catch (e) { return fail(e); }
});
ipcMain.handle("bedrock:backup", (_e, dir) => task("Backing up world", null, async () => {
  const world = bedrock.checkWorld(bedrockPlace().worldRoots, dir);
  return { backup: bedrock.backupWorld(bedrockBackups(), world, "Saved by hand") };
}));
ipcMain.handle("bedrock:restore", (_e, dir, id) => task("Rolling back world", null, async () => {
  await bedrockClosed();
  const world = bedrock.checkWorld(bedrockPlace().worldRoots, dir);
  bedrock.backupWorld(bedrockBackups(), world, "Before rollback");
  bedrock.restoreWorld(bedrockBackups(), world, id);
  log(`Rolled back Bedrock world ${path.basename(world)}.`);
}));
ipcMain.handle("bedrock:delete-backup", (_e, dir, id) => {
  try { bedrock.deleteBackup(bedrockBackups(), bedrock.checkWorld(bedrockPlace().worldRoots, dir), id); return { ok: true }; } catch (e) { return fail(e); }
});
ipcMain.handle("bedrock:export-world", async (_e, dir, name) => {
  let world;
  try { world = bedrock.checkWorld(bedrockPlace().worldRoots, dir); } catch (e) { return fail(e); }
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: "Export world", defaultPath: path.join(app.getPath("documents"), `${String(name || "world").replace(/[\\/:*?"<>|]/g, "_")}.mcworld`),
    filters: [{ name: "Bedrock world", extensions: ["mcworld"] }]
  });
  if (canceled || !filePath) return { ok: true, canceled: true };
  return task("Exporting world", null, async () => { bedrock.exportWorld(world, filePath); return { file: filePath }; });
});
ipcMain.handle("bedrock:import-world", async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: "Import a Bedrock world", properties: ["openFile"], filters: [{ name: "Bedrock world", extensions: ["mcworld", "zip"] }]
  });
  if (canceled || !filePaths[0]) return { ok: true, canceled: true };
  return task("Importing world", null, async () => ({ dir: bedrock.importWorld(filePaths[0], bedrockPlace().worldRoots) }));
});
ipcMain.handle("bedrock:packs", () => {
  try { return { ok: true, packs: bedrock.listPacks(bedrockPlace().packRoots) }; } catch (e) { return fail(e); }
});
ipcMain.handle("bedrock:install-addon", async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: "Add Bedrock add-ons", properties: ["openFile", "multiSelections"],
    filters: [{ name: "Bedrock add-ons", extensions: ["mcpack", "mcaddon", "mctemplate", "zip"] }]
  });
  if (canceled || !filePaths.length) return { ok: true, canceled: true };
  return task("Installing add-ons", null, async () => {
    const installed = [];
    for (const f of filePaths) installed.push(...bedrock.installAddon(f, bedrockPlace().packRoot));
    log(`Installed ${installed.map(p => `${p.name} (${p.type})`).join(", ")}`);
    return { installed };
  });
});
ipcMain.handle("bedrock:remove-pack", (_e, dir) => {
  try { bedrock.removePack(bedrockPlace().packRoots, dir); return { ok: true }; } catch (e) { return fail(e); }
});
ipcMain.handle("bedrock:choose-folder", async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, { title: "Choose Bedrock's com.mojang folder", properties: ["openDirectory"] });
  if (canceled || !filePaths[0]) return { ok: true, canceled: true };
  let dir = filePaths[0];
  // Accept the world folder's parent or a folder that contains com.mojang too.
  if (path.basename(dir) === "minecraftWorlds") dir = path.dirname(dir);
  else if (fs.existsSync(path.join(dir, "com.mojang"))) dir = path.join(dir, "com.mojang");
  else if (fs.existsSync(path.join(dir, "games", "com.mojang"))) dir = path.join(dir, "games", "com.mojang");
  return { ok: true, state: store.updateSettings({ bedrockDir: dir }) };
});
ipcMain.handle("bedrock:open", async (_e, dir) => {
  const place = bedrockPlace();
  const target = dir ? bedrock.checkWorld(place.worldRoots, dir) : place.worldRoots[0];
  if (!target) return fail(new Error("Bedrock's data folder wasn't found."));
  return { ok: !(await shell.openPath(target)) };
});

// ---- Discord status -------------------------------------------------------------

const appStarted = Date.now();
let bedrockSince = null;

function watchGameLine(line) {
  if (!game) return;
  const host = friends.readHostLine(String(line));
  if (host?.address) shareWorld(host.address);
  else if (host?.closed && game.share) { game.share = null; send("friends:share", null); refreshPresence(); }
  const where = readGameLine(String(line));
  if (where) { game.where = where; refreshPresence(); }
}

/** Works out what Discord should show right now. */
function refreshPresence() {
  if (!presence) return;
  const settings = store.snapshot().settings;
  const base = { assets: { large_image: "hearth-discord-logo", large_text: `Hearth ${app.getVersion()}` }, instance: false };

  if (game?.started) {
    const instance = store.getInstance(game.instanceId);
    const w = game.where || { where: "menu" };
    let stateText = "In the menus";
    if (w.where === "singleplayer") stateText = "Singleplayer";
    if (w.where === "lan") stateText = game.share ? "Hosting a world for friends" : "Hosting a LAN world";
    if (w.where === "server") {
      const name = settings.discordShowServer ? publicServerName(w.server) : null;
      stateText = name ? `On ${name}` : "On a server";
    }
    presence.set({
      ...base,
      details: `${instance?.name || "Minecraft"} · ${instance?.version || ""}`.trim(),
      state: stateText,
      timestamps: { start: game.started }
    });
    return;
  }
  if (bedrockSince) {
    presence.set({ ...base, details: "Minecraft: Bedrock Edition", state: "Started from Hearth", timestamps: { start: bedrockSince } });
    return;
  }
  presence.set({ ...base, details: "In the launcher", state: "Choosing what to play", timestamps: { start: appStarted } });
}

/** Bedrock runs outside Hearth: check now and then whether it's still open. */
function watchBedrock() {
  bedrockSince = Date.now();
  refreshPresence();
  const timer = setInterval(async () => {
    if (await bedrock.isRunning()) return;
    clearInterval(timer);
    bedrockSince = null;
    refreshPresence();
  }, 30000);
}

/** Adds a play session to the instance's total (sessions under 10 seconds are crashes, not play). */
function addPlayTime(instanceId, ms) {
  const instance = store.getInstance(instanceId);
  if (instance && ms >= 10000) store.patchInstance(instanceId, { playTimeMs: (instance.playTimeMs || 0) + ms });
}

// ---- Lifecycle -------------------------------------------------------------

// Only one Hearth at a time: a double-click (or several) on the AppImage used to start
// extra copies that each grabbed the Discord status and the data folder. A second copy
// now just brings the open window to the front and quits.
if (!app.requestSingleInstanceLock()) {
  app.exit(0);
} else {
  app.on("second-instance", () => {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });
}

app.whenReady().then(() => {
  updates = new Updates({ currentVersion: (!app.isPackaged && process.env.HEARTH_FAKE_VERSION) || app.getVersion(), // fake version: testing from source only
    packaged: app.isPackaged, log: writeLog });
  writeLog(`Hearth ${app.getVersion()} starting on ${process.platform} ${os.release()} (${process.arch})`);
  store = new Store(paths.store());
  account = new Accounts(path.join(app.getPath("userData"), "accounts"), paths.token());
  presence = new Presence({ clientId: DISCORD_CLIENT_ID, log: writeLog });
  presence.setEnabled(store.snapshot().settings.discordStatus);
  refreshPresence();
  presence.start();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Count the session if the launcher is closed while the game is still running.
app.on("before-quit", () => {
  presence?.stop();
  if (game?.started) { addPlayTime(game.instanceId, Date.now() - game.started); game.started = Date.now(); }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
