const { contextBridge, ipcRenderer } = require("electron");

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);
const listen = channel => callback => ipcRenderer.on(channel, (_event, data) => callback(data));

contextBridge.exposeInMainWorld("launcher", {
  info: () => invoke("app:info"),
  openLog: () => invoke("app:open-log"),
  updates: {
    check: () => invoke("updates:check"),
    install: () => invoke("updates:install"),
    open: url => invoke("updates:open", url),
    onProgress: listen("updates:progress")
  },

  getState: () => invoke("store:get"),
  saveSettings: patch => invoke("settings:save", patch),
  saveInstance: instance => invoke("instances:save", instance),
  deleteInstance: id => invoke("instances:delete", id),
  selectInstance: id => invoke("instances:select", id),
  openFolder: id => invoke("instances:open-folder", id),

  listVersions: force => invoke("versions:list", force),
  loaderVersions: (loader, mc) => invoke("loaders:versions", loader, mc),

  search: params => invoke("modrinth:search", params),
  listMods: id => invoke("mods:list", id),
  installMod: (id, projectId) => invoke("mods:install", id, projectId),
  setModEnabled: (id, file, enabled) => invoke("mods:set-enabled", id, file, enabled),
  removeMod: (id, file) => invoke("mods:remove", id, file),
  addModFiles: id => invoke("mods:add-files", id),
  checkModUpdates: id => invoke("mods:check-updates", id),
  updateMods: (id, updates) => invoke("mods:update", id, updates),
  updateAllMods: id => invoke("mods:update-all", id),
  listFiles: (id, rel) => invoke("files:list", id, rel),
  openPath: (id, rel) => invoke("files:open", id, rel),
  listWorlds: id => invoke("worlds:list", id),
  listRecent: () => invoke("recent:list"),
  latestLog: id => invoke("logs:latest", id),
  tuneUp: id => invoke("mods:tune-up", id),
  detectPC: () => invoke("perf:detect"),
  boost: id => invoke("perf:boost", id),
  content: {
    list: (id, kind, world) => invoke("content:list", id, kind, world),
    install: (id, kind, projectId, world) => invoke("content:install", id, kind, projectId, world),
    remove: (id, kind, file, world) => invoke("content:remove", id, kind, file, world),
    useShader: (id, file) => invoke("content:use-shader", id, file)
  },
  bedrock: {
    status: () => invoke("bedrock:status"),
    launch: () => invoke("bedrock:launch"),
    worlds: () => invoke("bedrock:worlds"),
    backups: dir => invoke("bedrock:backups", dir),
    backup: dir => invoke("bedrock:backup", dir),
    restore: (dir, id) => invoke("bedrock:restore", dir, id),
    deleteBackup: (dir, id) => invoke("bedrock:delete-backup", dir, id),
    exportWorld: (dir, name) => invoke("bedrock:export-world", dir, name),
    importWorld: () => invoke("bedrock:import-world"),
    packs: () => invoke("bedrock:packs"),
    installAddon: () => invoke("bedrock:install-addon"),
    removePack: dir => invoke("bedrock:remove-pack", dir),
    chooseFolder: () => invoke("bedrock:choose-folder"),
    open: dir => invoke("bedrock:open", dir)
  },
  instanceStatus: id => invoke("instances:status", id),
  listSnapshots: id => invoke("snapshots:list", id),
  createSnapshot: (id, label) => invoke("snapshots:create", id, label),
  restoreSnapshot: (id, snapshotId) => invoke("snapshots:restore", id, snapshotId),
  deleteSnapshot: (id, snapshotId) => invoke("snapshots:delete", id, snapshotId),

  installModpack: projectId => invoke("modpacks:install", projectId),
  importModpack: () => invoke("modpacks:import"),
  exportInstance: id => invoke("instances:export", id),
  checkModpackUpdate: id => invoke("modpacks:check-update", id),
  updateModpack: id => invoke("modpacks:update", id),

  accounts: {
    list: () => invoke("accounts:list"),
    addMicrosoft: () => invoke("accounts:add-microsoft"),
    addOffline: name => invoke("accounts:add-offline", name),
    select: id => invoke("accounts:select", id),
    remove: id => invoke("accounts:remove", id)
  },

  launch: (instanceId, opts) => invoke("game:launch", instanceId, opts),
  stopGame: confirmed => invoke("game:stop", confirmed),
  friends: {
    prepareHost: id => invoke("friends:prepare-host", id),
    current: () => invoke("friends:current"),
    copy: () => invoke("friends:copy"),
    parse: text => invoke("friends:parse", text),
    onShare: listen("friends:share")
  },

  onLog: listen("launcher:log"),
  onProgress: listen("launcher:progress"),
  onState: listen("launcher:state")
});
