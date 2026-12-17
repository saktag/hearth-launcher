const api = window.launcher;
const $ = id => document.getElementById(id);

const state = {
  settings: {},
  instances: [],
  selectedId: null,
  running: null,
  stopping: false,
  account: null,
  versions: [],
  latest: null
};

// ---- Helpers ---------------------------------------------------------------

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

let toastTimer;
function toast(message, isError = false) {
  const t = $("toast");
  t.textContent = message;
  t.classList.toggle("error", isError);
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 4000);
}

const LOADER_LABEL = { fabric: "Fabric", quilt: "Quilt", forge: "Forge", neoforge: "NeoForge" };
const loaderText = inst => (inst.loader?.type ? LOADER_LABEL[inst.loader.type] || inst.loader.type : "Vanilla");
const TYPE_LABEL = { release: "Release", snapshot: "Snapshot", old_beta: "Beta", old_alpha: "Alpha" };
const typeClass = type => (type === "snapshot" ? "type-snapshot" : type?.startsWith("old_") ? "type-old" : "");

// Every instance gets its own pixel-art emblem, generated from its id (same instance, same emblem).
// [light, main, shadow, background]
const EMBLEM_COLORS = [
  ["#ffd36b", "#f97a1a", "#8a2c0c", "#2a1209"], ["#ffe9a8", "#e8b130", "#7a4a0c", "#271a08"],
  ["#ff9b8a", "#e0452b", "#7a1a10", "#2a0d0a"], ["#d9f99d", "#84cc16", "#3f6212", "#141f08"],
  ["#bae6fd", "#38bdf8", "#0c4a6e", "#0a1a26"], ["#e9d5ff", "#a855f7", "#581c87", "#1b0d2b"],
  ["#fbcfe8", "#ec4899", "#831843", "#2a0a19"], ["#99f6e4", "#14b8a6", "#134e4a", "#08201e"]
];
function emblem(seed) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const [light, main, shadow, bg] = EMBLEM_COLORS[h % EMBLEM_COLORS.length];
  const rand = () => ((h = (Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296);
  let rects = `<rect width="8" height="8" fill="${bg}"/>`;
  for (let y = 1; y < 7; y++) {
    for (let x = 1; x < 4; x++) {
      const r = rand();
      if (r < 0.45) continue;
      const fill = r > 0.88 ? light : y > 4 && r < 0.6 ? shadow : main;
      rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}"/><rect x="${7 - x}" y="${y}" width="1" height="1" fill="${fill}"/>`;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges">${rects}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
function badge(instance) {
  const img = el("img", instance.modpack?.iconUrl ? "badge object-cover" : "badge pixel-img");
  img.src = instance.modpack?.iconUrl || emblem(instance.id);
  img.alt = "";
  return img;
}

/** Play-time label; instances played before tracking existed say so instead of "not played". */
const playLabel = inst => (inst.playTimeMs ? playTime(inst.playTimeMs) : inst.lastPlayed ? "From next session" : "Not played yet");

function playTime(ms) {
  const mins = Math.round((ms || 0) / 60000);
  if (mins < 1) return "Not played yet";
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)} h ${mins % 60} min`;
}

function timeAgo(ts) {
  if (!ts) return "Never played";
  const mins = Math.round((Date.now() - ts) / 60000);
  if (mins < 1) return "Played just now";
  if (mins < 60) return `Played ${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `Played ${hours} h ago`;
  const days = Math.round(hours / 24);
  return `Played ${days} day${days === 1 ? "" : "s"} ago`;
}

const selected = () => state.instances.find(i => i.id === state.selectedId) || state.instances[0] || null;

function applyState(next) {
  const wasRunning = state.running;
  Object.assign(state, next);
  render();
  if (wasRunning && !state.running) refreshRecent(); // new worlds or servers from that session
}

// ---- Navigation ------------------------------------------------------------

let currentView = "play";
function showView(name) {
  currentView = name;
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === `view-${name}`));
  document.querySelectorAll("[data-view]").forEach(b => b.classList.toggle("active", b.dataset.view === name));
  if (name === "play") refreshRecent();
  if (name === "mods") refreshMods();
  if (name === "modpacks" && !packsSearch.loaded) searchPacks();
  if (name === "packs") loadPacksView();
  if (name === "bedrock") loadBedrock();
  if (name === "bedrock-worlds") loadBedrockWorlds();
  if (name === "bedrock-addons") loadBedrockPacks();
}
document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => showView(b.dataset.view)));
document.querySelectorAll("[data-goto]").forEach(b => b.addEventListener("click", () => showView(b.dataset.goto)));

// ---- Rendering -------------------------------------------------------------

function render() {
  renderEdition();
  renderHero();
  renderQuickInstances();
  renderRecent();
  renderHomeBoost();
  renderInstanceList();
  renderAccount();
  renderModsInstancePicker();
  renderInstalledPacks();
  if (currentView === "instance") renderInstancePage();
  $("instance-count").textContent = state.instances.length;
}

function renderHero() {
  const inst = selected();
  $("hero-name").textContent = inst ? inst.name : "No instance yet";
  $("hero-version").textContent = inst ? `Minecraft ${inst.version}` : "Create one to start playing";
  $("hero-type").textContent = inst ? TYPE_LABEL[inst.versionType] || inst.versionType : "";
  $("hero-type").className = `chip ${inst ? typeClass(inst.versionType) : "hidden"}`;
  $("hero-loader").textContent = inst?.loader?.type ? `${loaderText(inst)}${inst.loader.version ? ` ${shortLoaderVersion(inst)}` : ""}` : "";
  $("hero-loader").classList.toggle("hidden", !inst?.loader?.type);
  $("hero-played").textContent = inst ? timeAgo(inst.lastPlayed) : "";
  $("hero-edit").textContent = inst ? "Manage instance" : "New instance";

  const button = $("launch-button");
  const running = state.running && state.running === inst?.id;
  button.disabled = running ? state.stopping : Boolean(state.running) || !inst;
  fireOrStop(button, running);
  button.textContent = running ? stopLabel() : state.running ? "Another game is running" : state.account ? "Play" : "Add account & Play";
}

// While its game is open, a Play button turns into a red Stop button.
const stopLabel = () => (state.stopping ? "Stopping…" : "Stop");
function fireOrStop(button, running) {
  button.classList.toggle("btn-fire", !running);
  button.classList.toggle("btn-stop", Boolean(running));
}

async function stopGame() {
  const r = await api.stopGame(false);
  if (r.confirm && confirm("Stop the game?\n\nMinecraft will save and close.")) await api.stopGame(true);
}

function renderQuickInstances() {
  const grid = $("quick-instances");
  grid.replaceChildren();
  const recent = [...state.instances].sort((a, b) => (b.lastPlayed || b.createdAt) - (a.lastPlayed || a.createdAt)).slice(0, 6);
  for (const inst of recent) {
    const card = el("div", `camp ${inst.id === selected()?.id ? "selected" : ""}`);
    const text = el("div", "min-w-0 w-full");
    text.append(el("div", "text-sm font-semibold truncate", inst.name));
    const meta = el("div", "text-xs text-muted mt-0.5 truncate", `${inst.version} · ${loaderText(inst)}`);
    if (inst.versionType !== "release") meta.append(el("span", `ml-1.5 ${typeClass(inst.versionType)}`, TYPE_LABEL[inst.versionType]));
    text.append(meta, el("div", "text-[11px] text-ember-300/80 mt-1.5", inst.playTimeMs ? `🔥 ${playTime(inst.playTimeMs)}` : playLabel(inst)));
    const open = el("button", "link", "Open ›");
    open.addEventListener("click", e => { e.stopPropagation(); openInstance(inst.id); });
    card.append(badge(inst), text, open);
    card.title = "Click to select · double-click to open";
    card.addEventListener("click", () => select(inst.id));
    card.addEventListener("dblclick", () => openInstance(inst.id));
    grid.append(card);
  }
  if (!recent.length) grid.append(el("p", "text-sm text-muted", "No instances yet — light your first one with New instance."));
}

// "Jump back in": recent worlds and saved servers, one click straight into the game.
let recentItems = [];
async function refreshRecent() {
  const r = await api.listRecent();
  recentItems = r.ok ? r.items : [];
  renderRecent();
}

function renderRecent() {
  const row = $("recent-row");
  row.replaceChildren();
  const items = recentItems.filter(i => state.instances.some(inst => inst.id === i.instanceId)).slice(0, 6);
  $("recent-block").classList.toggle("hidden", !items.length);
  for (const item of items) {
    const inst = state.instances.find(i => i.id === item.instanceId);
    const isServer = item.kind === "server";
    // Minecraft names every server "Minecraft Server" unless the player renames it.
    const title = isServer && /^Minecraft Server$/i.test(item.name) ? item.target.replace(/:25565$/, "") : item.name;
    const tile = el("button", "recent px");
    tile.disabled = Boolean(state.running);
    const icon = el("img", "recent-icon px");
    icon.src = item.icon || emblem(`${item.instanceId}:${item.target}`);
    icon.alt = "";
    const text = el("div", "min-w-0 flex-1");
    text.append(
      el("div", `recent-kind ${isServer ? "text-sky-300/80" : "text-emerald-300/80"}`, isServer ? "Server" : "World"),
      el("div", "text-sm font-semibold truncate", title),
      el("div", "text-xs text-muted truncate", inst.name)
    );
    tile.append(icon, text, el("span", "recent-go", "▶"));
    tile.title = isServer ? `Join ${item.target} with ${inst.name}` : `Open "${item.name}" in ${inst.name}`;
    tile.addEventListener("click", async () => {
      if (state.running) return;
      await select(inst.id);
      launch(isServer ? { join: item.target } : { world: item.target });
    });
    row.append(tile);
  }
}

// Home cards: Play with friends and Boost lead to the same tools on the instance page.
function homeInstance() {
  const inst = selected();
  if (!inst) { toast("Make an instance first", true); return null; }
  openInstance(inst.id);
  return inst;
}
$("home-host").addEventListener("click", () => { if (homeInstance()) $("friends-host").click(); });
$("home-join").addEventListener("click", () => { if (homeInstance()) $("friends-join").click(); });
$("home-boost-go").addEventListener("click", () => { if (homeInstance()) $("perf-boost").click(); });

function renderHomeBoost() {
  const inst = selected();
  const tier = typeof pcInfo !== "undefined" && pcInfo ? pcInfo.tier : null;
  // Only suggest Boost where it helps: a low or mid-range PC and an instance not boosted yet.
  const show = Boolean(inst && !inst.boost && (tier === "low" || tier === "medium"));
  $("home-boost").classList.toggle("hidden", !show);
  if (show) $("home-boost-text").textContent = `Your PC is ${tier === "low" ? "on the low end" : "mid-range"}${pcInfo.gpu ? ` (${pcInfo.gpu})` : ""}. Boost "${inst.name}" with free FPS mods and lighter settings. A snapshot is saved first.`;
  $("home-boost-go").disabled = Boolean(state.running);
}

function renderInstanceList() {
  const list = $("instance-list");
  list.replaceChildren();
  if (!state.instances.length) {
    list.append(el("p", "p-6 text-sm text-muted", "No instances yet. Create one to pick any Minecraft version — from Alpha to the latest release."));
    return;
  }
  for (const inst of state.instances) {
    const isSelected = inst.id === selected()?.id;
    const row = el("div", `inst-row px ${isSelected ? "selected" : ""}`);
    const text = el("div", "flex-1 min-w-0");
    const name = el("div", "flex items-center gap-2 min-w-0");
    name.append(el("span", "text-[15px] font-semibold truncate", inst.name));
    if (isSelected) name.append(el("span", "tier-chip bg-ember-400/15 text-ember-300", "Selected"));
    const chips = el("div", "flex flex-wrap items-center gap-1.5 mt-1.5");
    chips.append(el("span", "chip", `Minecraft ${inst.version}`));
    if (inst.versionType !== "release") chips.append(el("span", `chip ${typeClass(inst.versionType)}`, TYPE_LABEL[inst.versionType] || inst.versionType));
    chips.append(el("span", "chip", loaderText(inst)));
    if (inst.modpack) chips.append(el("span", "chip", `Modpack ${inst.modpack.versionNumber || ""}`.trim()));
    if (inst.boost) chips.append(el("span", "chip text-ember-300", "Boosted"));
    const played = el("span", "text-xs text-muted ml-1", inst.playTimeMs ? `🔥 ${playTime(inst.playTimeMs)} · ${timeAgo(inst.lastPlayed)}` : timeAgo(inst.lastPlayed));
    chips.append(played);
    text.append(name, chips);

    const actions = el("div", "flex items-center gap-2");
    const button = (label, cls, fn, title) => {
      const b = el("button", cls, label);
      if (title) b.title = title;
      b.addEventListener("click", e => { e.stopPropagation(); fn(); });
      actions.append(b);
      return b;
    };
    const tools = el("div", "inst-row-tools");
    for (const [label, fn, extra] of [["Edit", () => openDialog(inst), ""], ["Delete", () => removeInstance(inst), "btn-danger"]]) {
      const b = el("button", `btn-icon ${extra}`, label);
      b.addEventListener("click", e => { e.stopPropagation(); fn(); });
      tools.append(b);
    }
    actions.append(tools);
    button("Open", "btn-ghost", () => openInstance(inst.id));
    const running = state.running === inst.id;
    const play = button(running ? stopLabel() : "Play", `btn-primary ${running ? "btn-stop" : "btn-fire"}`, () => {
      if (running) return stopGame();
      select(inst.id); showView("play"); launch();
    });
    play.disabled = running ? state.stopping : Boolean(state.running);

    const icon = badge(inst);
    row.append(icon, text, actions);
    row.addEventListener("click", () => openInstance(inst.id));
    list.append(row);
  }
}

function renderAccount() {
  const a = state.account;
  const count = state.accounts?.accounts.length || 0;
  $("account-name").textContent = a ? a.name : "No account";
  $("account-action").textContent = a
    ? `${a.type === "offline" ? "Offline" : a.demo ? "Demo" : "Microsoft"} · ${count > 1 ? `${count} accounts · switch` : "manage"}`
    : "Add an account";
  const avatar = $("avatar");
  avatar.replaceChildren();
  if (a) {
    const img = el("img", "w-full h-full pixel-img");
    img.src = emblem(a.id);
    img.alt = "";
    avatar.append(img);
  } else avatar.textContent = "?";
}

function renderSettings() {
  const s = state.settings;
  $("memory").value = s.memoryGb;
  $("memory-label").textContent = `${s.memoryGb} GB`;
  $("java-path").value = s.javaPath;
  $("close-on-launch").checked = s.closeOnLaunch;
  $("discord-status").checked = s.discordStatus !== false;
  $("discord-server").checked = s.discordShowServer !== false;
  $("discord-server").disabled = s.discordStatus === false;
}

// ---- Actions ---------------------------------------------------------------

async function select(id) {
  applyState(await api.selectInstance(id));
}

async function removeInstance(inst) {
  if (!confirm(`Delete "${inst.name}" from the launcher?\n\nIts worlds stay on disk in the instance folder.`)) return;
  applyState(await api.deleteInstance(inst.id));
  if (currentView === "instance" && page.id === inst.id) showView("instances");
}

// ---- Accounts: up to 5, Microsoft and offline -------------------------------

function applyAccounts(summary) {
  state.accounts = summary;
  state.account = summary.accounts.find(a => a.id === summary.active) || null;
  render();
  if ($("accounts-dialog").open) renderAccountsDialog();
}

function renderAccountsDialog() {
  const s = state.accounts || { accounts: [], max: 5, offlineAllowed: false };
  $("accounts-count").textContent = `${s.accounts.length} / ${s.max}`;
  const full = s.accounts.length >= s.max;
  const list = $("accounts-list");
  list.replaceChildren();
  if (!s.accounts.length) list.append(el("p", "text-xs text-muted", "No accounts yet. Add your Microsoft account to start."));
  for (const a of s.accounts) {
    const row = el("div", `place-option ${a.id === s.active ? "active" : ""}`);
    const img = el("img", "badge pixel-img");
    img.src = emblem(a.id);
    img.alt = "";
    const text = el("span", "flex-1 min-w-0");
    text.append(el("span", "block text-sm font-medium truncate", a.name),
      el("span", "block text-[11px] text-muted", a.type === "offline" ? "Offline · single-player & LAN" : a.demo ? "Microsoft · demo" : "Microsoft · online"));
    row.append(img, text);
    if (a.id !== s.active) {
      const use = el("button", "link", "Use");
      use.addEventListener("click", async () => { const r = await api.accounts.select(a.id); r.ok ? applyAccounts(r) : toast(r.error, true); });
      row.append(use);
    } else row.append(el("span", "text-[11px] text-ember-300", "In use"));
    const del = el("button", "btn-icon btn-danger", "✕");
    del.title = "Remove account";
    del.addEventListener("click", async () => {
      const warn = a.type === "microsoft" && s.accounts.some(x => x.type === "offline") && s.accounts.filter(x => x.type === "microsoft").length === 1
        ? "\n\nThis is your only Microsoft account, so your offline accounts will be removed too." : "";
      if (!confirm(`Remove ${a.name}?${warn}`)) return;
      const r = await api.accounts.remove(a.id);
      r.ok ? applyAccounts(r) : toast(r.error, true);
    });
    row.append(del);
    list.append(row);
  }
  $("accounts-add-ms").disabled = full;
  $("accounts-offline-name").disabled = full || !s.offlineAllowed;
  $("accounts-add-offline").disabled = full || !s.offlineAllowed;
  $("accounts-offline-note").textContent = full
    ? `That's the limit of ${s.max} accounts. Remove one to add another.`
    : s.offlineAllowed
      ? "Any name you like (3–16 letters, numbers or _). Offline accounts can play single-player and LAN, but not online servers."
      : "Offline accounts unlock once a Microsoft account that owns Minecraft: Java Edition is added.";
}

function openAccounts() {
  renderAccountsDialog();
  $("accounts-dialog").showModal();
}

$("account-button").addEventListener("click", openAccounts);
$("accounts-close").addEventListener("click", () => $("accounts-dialog").close());
$("accounts-add-ms").addEventListener("click", async () => {
  toast("Opening Microsoft sign-in…");
  const r = await api.accounts.addMicrosoft();
  if (!r.ok) return toast(r.error || "Sign-in failed", true);
  applyAccounts(r);
  toast(`Added ${state.account?.name}`);
});
async function addOffline() {
  const name = $("accounts-offline-name").value.trim();
  const r = await api.accounts.addOffline(name);
  if (!r.ok) return toast(r.error, true);
  $("accounts-offline-name").value = "";
  applyAccounts(r);
  toast(`Added offline account ${name}`);
}
$("accounts-add-offline").addEventListener("click", addOffline);
$("accounts-offline-name").addEventListener("keydown", e => { if (e.key === "Enter") addOffline(); });

async function launch(opts) {
  const inst = selected();
  if (!inst || state.running) return;
  if (!state.account) { openAccounts(); return; }

  state.running = inst.id;
  renderHero();
  setProgress({ label: "Starting…" });
  openConsole(true);

  const result = await api.launch(inst.id, opts);
  if (result.stopped) toast("Game stopped");
  else if (!result.ok) toast(result.error, true);
  else toast(`${inst.name} is starting`);
  applyState(await api.getState());
}
$("launch-button").addEventListener("click", () => (state.running ? stopGame() : launch()));
$("hero-edit").addEventListener("click", () => (selected() ? openInstance(selected().id) : $("choice-dialog").showModal()));

function shortLoaderVersion(inst) {
  const v = inst.loader?.version || "";
  return inst.loader?.type === "forge" ? v.replace(`${inst.version}-`, "").replace(new RegExp(`-${inst.version}$`), "") : v;
}
$("new-instance").addEventListener("click", () => $("choice-dialog").showModal());
$("choice-close").addEventListener("click", () => $("choice-dialog").close());
$("choice-custom").addEventListener("click", () => { $("choice-dialog").close(); openDialog(null); });
$("choice-browse").addEventListener("click", () => { $("choice-dialog").close(); showView("modpacks"); });
$("choice-import").addEventListener("click", () => { $("choice-dialog").close(); importPack(); });

// ---- Settings --------------------------------------------------------------

async function saveSettings(patch) {
  const next = await api.saveSettings(patch);
  state.settings = next.settings;
  renderSettings();
}
$("memory").addEventListener("input", e => ($("memory-label").textContent = `${e.target.value} GB`));
$("memory").addEventListener("change", e => saveSettings({ memoryGb: e.target.value }));
$("java-path").addEventListener("change", e => saveSettings({ javaPath: e.target.value }));
$("close-on-launch").addEventListener("change", e => saveSettings({ closeOnLaunch: e.target.checked }));
$("discord-status").addEventListener("change", e => saveSettings({ discordStatus: e.target.checked }));
$("discord-server").addEventListener("change", e => saveSettings({ discordShowServer: e.target.checked }));
$("open-root").addEventListener("click", () => api.openFolder(null));
$("open-log").addEventListener("click", () => api.openLog());

// ---- Instance dialog -------------------------------------------------------

const dialog = { editingId: null, filter: "release", version: null, type: null, loader: "", loaderVersion: null };

function openDialog(inst) {
  if (!inst) {
    dialog.editingId = null;
    dialog.version = state.latest?.release || null;
    dialog.type = "release";
    dialog.loader = "";
    dialog.loaderVersion = null;
    $("instance-name").value = "";
    $("dialog-title").textContent = "New instance";
  } else {
    dialog.editingId = inst.id;
    dialog.version = inst.version;
    dialog.type = inst.versionType;
    dialog.loader = inst.loader?.type || "";
    dialog.loaderVersion = inst.loader?.version || null;
    $("instance-name").value = inst.name;
    $("dialog-title").textContent = "Edit instance";
  }
  dialog.filter = dialog.type === "snapshot" ? "snapshot" : dialog.type?.startsWith("old_") ? "old" : "release";
  $("version-search").value = "";
  renderVersionList();
  loadLoaderVersions();
  $("instance-dialog").showModal();
  document.querySelector("#version-list .version.active")?.scrollIntoView({ block: "center" });
  $("instance-name").focus();
}

function renderVersionList() {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.filter === dialog.filter));
  $("version-selected").textContent = dialog.version ? `Selected: ${dialog.version}` : "";

  const query = $("version-search").value.trim().toLowerCase();
  const matches = state.versions.filter(v =>
    (dialog.filter === "old" ? v.type.startsWith("old_") : v.type === dialog.filter) &&
    (!query || v.id.toLowerCase().includes(query)));

  const list = $("version-list");
  list.replaceChildren();
  if (!state.versions.length) {
    list.append(el("p", "p-4 text-sm text-muted", "Couldn't load the version list. Check your internet connection."));
    return;
  }
  for (const v of matches) {
    const row = el("button", `version ${v.id === dialog.version ? "active" : ""}`);
    row.type = "button";
    const label = el("span", "", v.id);
    if (v.id === state.latest?.release) label.append(el("span", "ml-2 text-[10px] text-ember-300", "LATEST"));
    row.append(label, el("span", "text-xs text-muted", new Date(v.releaseTime).toLocaleDateString()));
    row.addEventListener("click", () => {
      if (dialog.version !== v.id) dialog.loaderVersion = null;
      dialog.version = v.id;
      dialog.type = v.type;
      renderVersionList();
      loadLoaderVersions();
    });
    list.append(row);
  }
  if (!matches.length) list.append(el("p", "p-4 text-sm text-muted", "No versions match."));
}

document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => {
  dialog.filter = t.dataset.filter;
  renderVersionList();
}));
$("version-search").addEventListener("input", renderVersionList);
$("version-search").addEventListener("keydown", e => { if (e.key === "Enter") e.preventDefault(); });
$("dialog-cancel").addEventListener("click", () => $("instance-dialog").close());

let loaderRequest = 0;
async function loadLoaderVersions() {
  document.querySelectorAll("[data-loader]").forEach(t => t.classList.toggle("active", t.dataset.loader === dialog.loader));
  const select = $("loader-version");
  select.replaceChildren();
  $("loader-note").textContent = "";
  if (!dialog.loader || !dialog.version) {
    select.disabled = true;
    select.append(el("option", "", dialog.loader ? "Choose a Minecraft version first" : "Automatic — set when you install a mod"));
    return;
  }
  select.disabled = true;
  select.append(el("option", "", "Loading…"));
  const request = ++loaderRequest;
  const result = await api.loaderVersions(dialog.loader, dialog.version);
  if (request !== loaderRequest) return;
  select.replaceChildren();
  const versions = result.ok ? result.versions : [];
  if (!versions.length) {
    select.append(el("option", "", result.ok ? `${LOADER_LABEL[dialog.loader]} isn't available for ${dialog.version}` : "Couldn't load versions"));
    $("loader-note").textContent = result.ok ? "Try another loader or version" : result.error;
    dialog.loaderVersion = null;
    return;
  }
  const preferred = versions.find(v => v.stable) || versions[0];
  if (!versions.some(v => v.id === dialog.loaderVersion)) dialog.loaderVersion = preferred.id;
  for (const v of versions) {
    const option = el("option", "", `${v.label || v.id}${v.id === preferred.id ? " (recommended)" : v.stable ? "" : " · beta"}`);
    option.value = v.id;
    option.selected = v.id === dialog.loaderVersion;
    select.append(option);
  }
  select.disabled = false;
}
document.querySelectorAll("[data-loader]").forEach(t => t.addEventListener("click", () => {
  dialog.loader = t.dataset.loader;
  dialog.loaderVersion = null;
  loadLoaderVersions();
}));
$("loader-version").addEventListener("change", e => (dialog.loaderVersion = e.target.value));

$("instance-form").addEventListener("submit", async e => {
  e.preventDefault();
  const name = $("instance-name").value.trim() || `Minecraft ${dialog.version}`;
  if (!dialog.version) return toast("Choose a Minecraft version.", true);
  if (dialog.loader && !dialog.loaderVersion) return toast(`${LOADER_LABEL[dialog.loader]} isn't available for Minecraft ${dialog.version}.`, true);
  const loader = dialog.loader ? { type: dialog.loader, version: dialog.loaderVersion } : null;
  const result = await api.saveInstance({ id: dialog.editingId, name, version: dialog.version, versionType: dialog.type, loader });
  if (!result.ok) return toast(result.error, true);
  $("instance-dialog").close();
  applyState(result.state);
});

// ---- Console & progress ----------------------------------------------------

function openConsole(open = $("console-output").classList.contains("hidden")) {
  $("console-output").classList.toggle("hidden", !open);
  $("console-clear").classList.toggle("hidden", !open);
  $("console-toggle").textContent = `${open ? "▾" : "▸"} Console`;
}
$("console-toggle").addEventListener("click", () => openConsole());
$("console-clear").addEventListener("click", () => ($("console-output").textContent = ""));

const MAX_LOG_CHARS = 200_000;
api.onLog(line => {
  const out = $("console-output");
  const atBottom = out.scrollTop + out.clientHeight >= out.scrollHeight - 20;
  out.textContent = (out.textContent + line + "\n").slice(-MAX_LOG_CHARS);
  if (atBottom) out.scrollTop = out.scrollHeight;
});

function setProgress(p) {
  $("progress").classList.toggle("hidden", !p);
  if (!p) return;
  $("progress-label").textContent = p.label;
  const known = Number.isFinite(p.total) && p.total > 0;
  $("progress-count").textContent = known ? `${p.done ?? 0} / ${p.total}` : "";
  $("progress-bar").classList.toggle("indeterminate", !known);
  $("progress-bar").style.width = known ? `${Math.min(100, ((p.done ?? 0) / p.total) * 100)}%` : "";
}
function setTask(p) {
  $("task").classList.toggle("hidden", !p);
  if (!p) return;
  const known = Number.isFinite(p.total) && p.total > 0;
  $("task-label").textContent = known ? `${p.label} · ${p.done ?? 0}/${p.total}` : p.label;
  $("task-bar").classList.toggle("indeterminate", !known);
  $("task-bar").style.width = known ? `${Math.min(100, ((p.done ?? 0) / p.total) * 100)}%` : "";
}
api.onProgress(p => {
  setTask(p);
  if (state.running || !p) setProgress(p);
});

api.onState(async ({ running, exitCode, stopped }) => {
  state.running = running;
  if (stopped) { if (exitCode !== undefined) toast("Game stopped"); }
  else if (exitCode != null) toast(exitCode === 0 ? "Minecraft closed" : `Minecraft exited with code ${exitCode}`, exitCode !== 0);
  applyState(await api.getState());
});

// ---- Instance page ---------------------------------------------------------

const page = { id: null, drawer: null, mods: [], updates: [], checked: false, dir: "", filter: "", status: null, report: null };
const pageInstance = () => state.instances.find(i => i.id === page.id) || null;

function openInstance(id) {
  if (page.id !== id) Object.assign(page, { id, mods: [], updates: [], checked: false, dir: "", filter: "", status: null, report: null });
  $("inst-mod-filter").value = page.filter;
  api.selectInstance(id).then(applyState);
  showView("instance");
  renderInstancePage();
  renderReport();
  loadPageMods();
  loadStatus();
}

// Status panel and snapshots
async function loadStatus() {
  const id = page.id;
  const r = await api.instanceStatus(id);
  if (page.id !== id || !r.ok) return;
  page.status = r;
  renderStatus();
}

function renderStatus() {
  const inst = pageInstance();
  const st = page.status;
  if (!inst) return;
  const rows = [
    ["Minecraft", inst.version],
    ["Loader", inst.loader?.type ? `${loaderText(inst)} ${inst.loader.version ? shortLoaderVersion(inst) : "(latest)"}` : "Vanilla"],
    ["Java", st?.java ? `Java ${st.java}${state.settings.javaPath ? " (custom)" : " · auto"}` : "—"],
    ["Memory", `${inst.memoryGb || state.settings.memoryGb} GB${inst.memoryGb ? " · Boost" : ""}`],
    ["Mods", st ? String(st.mods) : "—"],
    ["Worlds", st ? String(st.worlds) : "—"],
    ["Play time", playLabel(inst)],
    ["Last played", timeAgo(inst.lastPlayed).replace(/^Played /, "")]
  ];
  const dl = $("inst-status");
  dl.replaceChildren();
  for (const [k, v] of rows) dl.append(el("dt", "", k), el("dd", "", v));

  renderPerf();
  renderFriends();

  const list = $("inst-snaps");
  list.replaceChildren();
  const snaps = st?.snapshots || [];
  if (!snaps.length) list.append(el("p", "text-xs text-muted", "No snapshots yet."));
  for (const snap of snaps) {
    const row = el("div", "snap");
    const text = el("div", "flex-1 min-w-0");
    text.append(el("div", "text-xs font-medium truncate", snap.label),
      el("div", "text-[11px] text-muted", `${fmtDate(snap.created)} · ${snap.mods} mods${snap.size ? ` · ${fmtSize(snap.size)}` : ""}`));
    const back = el("button", "link", "Roll back");
    back.addEventListener("click", () => rollBack(snap));
    const del = el("button", "btn-icon btn-danger", "✕");
    del.title = "Delete snapshot";
    del.addEventListener("click", async () => {
      if (!confirm(`Delete the snapshot "${snap.label}"?`)) return;
      const r = await api.deleteSnapshot(page.id, snap.id);
      if (!r.ok) toast(r.error, true);
      loadStatus();
    });
    row.append(text, back, del);
    list.append(row);
  }
}

async function rollBack(snap) {
  if (!confirm(`Roll back to "${snap.label}" (${fmtDate(snap.created)})?\n\nMods and settings go back to how they were then. Worlds aren't touched, and your current setup is saved as a snapshot first.`)) return;
  const r = await api.restoreSnapshot(page.id, snap.id);
  if (!r.ok) return toast(r.error, true);
  applyState(r.state);
  toast(`Rolled back to "${snap.label}"`);
  Object.assign(page, { mods: [], updates: [], checked: false, report: null });
  renderReport();
  loadPageMods();
  loadStatus();
}

$("inst-snap-save").addEventListener("click", async () => {
  const r = await api.createSnapshot(page.id, `Saved by hand`);
  if (!r.ok) return toast(r.error, true);
  toast("Snapshot saved");
  loadStatus();
});

// Play with friends: host (e4mc gives the LAN world a public address) or join by invite
let share = null; // { address, invite } while this PC's world is open to friends
api.friends.current().then(s => { share = s; renderFriends(); });
api.friends.onShare(s => {
  share = s;
  renderFriends();
  if (s) toast("Your world is open to friends. The invite is copied: paste it to them.");
});

function renderFriends() {
  const inst = pageInstance();
  const live = Boolean(share && inst && state.running === inst.id);
  $("friends-idle").classList.toggle("hidden", live);
  $("friends-live").classList.toggle("hidden", !live);
  if (live) $("friends-address").textContent = share.address;
  $("friends-host").disabled = $("friends-join").disabled = Boolean(state.running);
}

$("friends-host").addEventListener("click", async () => {
  const inst = pageInstance();
  if (!inst) return;
  if (!state.account) { openAccounts(); return; }
  if (!inst.loader?.type && !confirm(`Host "${inst.name}" for friends?\n\nThis instance is vanilla. Hosting adds the Fabric mod loader and the free e4mc mod, which gives your world an address friends can join.`)) return;
  const btn = $("friends-host");
  btn.disabled = true;
  btn.textContent = "Getting ready…";
  const r = await api.friends.prepareHost(inst.id);
  btn.textContent = "Host";
  btn.disabled = false;
  if (!r.ok) return toast(r.error, true);
  applyState(r.state);
  await select(inst.id);
  await launch();
  alert("Minecraft is starting.\n\n1. Open your world.\n2. Press Esc → Open to LAN → Start LAN World.\n3. Hearth copies the invite for you. Send it to your friends.\n\nFriends don't need any mods to join, just the same Minecraft version.");
});

$("friends-copy").addEventListener("click", async () => {
  const r = await api.friends.copy();
  toast(r.ok ? "Invite copied" : "Your world isn't open right now", !r.ok);
});

let joinTarget = null;
$("friends-join").addEventListener("click", () => {
  $("join-text").value = "";
  $("join-info").textContent = "";
  $("join-ok").disabled = true;
  joinTarget = null;
  $("join-dialog").showModal();
  $("join-text").focus();
});
$("join-text").addEventListener("input", async () => {
  const inst = pageInstance();
  const parsed = await api.friends.parse($("join-text").value);
  joinTarget = parsed;
  const info = $("join-info");
  $("join-ok").disabled = !parsed;
  if (!parsed) { info.className = "text-xs mt-2 min-h-[1rem] text-muted"; info.textContent = $("join-text").value.trim() ? "That doesn't look like an invite or address." : ""; return; }
  const mismatch = parsed.version && inst && parsed.version !== inst.version;
  info.className = `text-xs mt-2 min-h-[1rem] ${mismatch ? "text-amber-200" : "text-slate-300"}`;
  info.textContent = mismatch
    ? `Your friend plays Minecraft ${parsed.version}, but this instance is ${inst.version}. Pick or make a ${parsed.version} instance, or joining will fail.`
    : `Joining ${parsed.address}${parsed.version ? ` · Minecraft ${parsed.version}` : ""} with "${inst?.name}"`;
});
$("join-cancel").addEventListener("click", () => $("join-dialog").close());
$("join-ok").addEventListener("click", async () => {
  const inst = pageInstance();
  if (!inst || !joinTarget) return;
  $("join-dialog").close();
  if (!state.account) { openAccounts(); return; }
  await select(inst.id);
  launch({ join: joinTarget.address });
});

// Performance (Low-end PC mode)
var pcInfo = null; // var: Home reads it before this line runs
api.detectPC().then(r => { if (r.ok) { pcInfo = r.pc; renderPerf(); renderHomeBoost(); } });

function renderPerf() {
  const inst = pageInstance();
  if (!inst) return;
  const chip = $("perf-tier");
  if (pcInfo) {
    chip.textContent = pcInfo.label;
    chip.dataset.tier = pcInfo.tier;
    chip.classList.remove("hidden");
    $("perf-pc").textContent = `${pcInfo.gpu} · ${pcInfo.ramGb} GB RAM · ${pcInfo.threads} threads`;
  }
  const b = inst.boost;
  const done = $("perf-done");
  done.classList.toggle("hidden", !b);
  $("perf-text").classList.toggle("hidden", Boolean(b));
  $("perf-boost").textContent = b ? "Boost again" : "Boost FPS";
  $("perf-boost").className = b ? "btn-ghost w-full mt-3" : "btn-primary btn-fire w-full mt-3";
  if (!b) return;
  done.replaceChildren(el("div", "text-ember-300 font-medium", `Boosted ${fmtDate(b.at)}`));
  const ul = el("ul");
  if (b.added.length) ul.append(el("li", "", `FPS mods: ${b.added.join(", ")}`));
  for (const v of b.video) ul.append(el("li", "", v));
  ul.append(el("li", "", `Memory: ${b.memoryGb} GB`));
  done.append(ul);
}

$("perf-boost").addEventListener("click", async () => {
  const inst = pageInstance();
  if (!inst) return;
  if (!inst.loader?.type && !confirm(`Boost "${inst.name}"?\n\nThis instance is vanilla. Boost adds the Fabric mod loader and FPS mods like Sodium. A snapshot is saved first, so you can roll back.`)) return;
  const btn = $("perf-boost");
  btn.disabled = true;
  btn.textContent = "Boosting…";
  const r = await api.boost(page.id);
  btn.disabled = false;
  if (!r.ok) { renderPerf(); return toast(r.error, true); }
  applyState(r.state);
  const parts = [];
  if (r.added.length) parts.push(`added ${r.added.length} FPS mod${r.added.length === 1 ? "" : "s"}`);
  if (r.video.length) parts.push("lighter video settings");
  parts.push(`${r.memoryGb} GB memory`);
  toast(`Boosted: ${parts.join(", ")}`);
  if (r.offline) toast("Couldn't download the FPS mods: the internet is slow or down. Press Boost again in a minute.", true);
  else if (!r.added.length && r.skipped.length) toast("No FPS mods exist for this Minecraft version, so only settings were changed.");
  Object.assign(page, { mods: [], updates: [], checked: false });
  await loadPageMods();
  loadStatus();
});

// Tune-up
$("inst-tuneup").addEventListener("click", async () => {
  const btn = $("inst-tuneup");
  btn.disabled = true;
  btn.textContent = "Tuning up…";
  const r = await api.tuneUp(page.id);
  btn.disabled = false;
  btn.textContent = "Tune-up";
  if (!r.ok) return toast(r.error, true);
  page.report = r.report;
  renderReport();
  Object.assign(page, { updates: [], checked: true });
  await loadPageMods();
  loadStatus();
  applyState(await api.getState());
});

function renderReport() {
  const box = $("inst-report");
  const rep = page.report;
  box.classList.toggle("hidden", !rep);
  if (!rep) return;
  box.replaceChildren();
  const head = el("div", "flex items-center justify-between mb-3");
  const fine = !rep.updated.length && !rep.added.length && !rep.conflicts.length && !rep.duplicates.length && !rep.problems.length;
  head.append(el("div", "panel-title mb-0", fine ? "Tune-up · all good" : "Tune-up report"));
  const close = el("button", "btn-icon", "Dismiss");
  close.addEventListener("click", () => { page.report = null; renderReport(); });
  head.append(close);
  box.append(head);
  if (fine) { box.append(el("p", "text-sm text-slate-300", "Everything is up to date, nothing is missing, and no mods clash.")); return; }
  const section = (title, items) => {
    if (!items.length) return;
    box.append(el("h3", "", title));
    const ul = el("ul");
    for (const t of items) ul.append(el("li", "", t));
    box.append(ul);
  };
  section(`Updated (${rep.updated.length})`, rep.updated.map(u => `${u.title}: ${u.from || "?"} → ${u.to}`));
  section(`Added missing mods (${rep.added.length})`, rep.added.map(a => `${a.title} — needed by ${a.for.slice(0, 3).join(", ")}${a.for.length > 3 ? ` and ${a.for.length - 3} more` : ""}`));
  section(`Clashes (${rep.conflicts.length})`, rep.conflicts.map(c => `${c.a} and ${c.b} don't work together — turn one of them off.`));
  section(`Installed twice (${rep.duplicates.length})`, rep.duplicates.map(d => `${d.title}: ${d.files.join(", ")} — remove the older file.`));
  section("Couldn't fix", rep.problems);
  if (rep.updated.length || rep.added.length) box.append(el("p", "text-xs text-muted", "A snapshot was saved first — roll back from the Snapshots panel if anything breaks."));
}

// Files / Worlds / Logs open in a drawer.
function openDrawer(name) {
  page.drawer = name;
  $("drawer-title").textContent = { files: "Files", worlds: "Worlds", logs: "Game log" }[name];
  document.querySelectorAll("[data-inst-pane]").forEach(p => p.classList.toggle("hidden", p.dataset.instPane !== name));
  if (!$("drawer").open) $("drawer").showModal();
  if (name === "files") loadFiles();
  if (name === "worlds") loadWorlds();
  if (name === "logs") loadLog();
}
document.querySelectorAll("[data-drawer]").forEach(b => b.addEventListener("click", () => openDrawer(b.dataset.drawer)));
$("drawer-close").addEventListener("click", () => $("drawer").close());

function renderInstancePage() {
  const inst = pageInstance();
  if (!inst) { if (currentView === "instance") showView("instances"); return; }
  $("inst-badge").replaceChildren(badge(inst));
  $("inst-name").textContent = inst.name;
  const loader = inst.loader?.type ? `${loaderText(inst)} ${inst.version}` : `Vanilla ${inst.version}`;
  $("inst-meta").textContent = `${loader} · ${timeAgo(inst.lastPlayed)}`;
  const running = state.running === inst.id;
  $("inst-play").disabled = running ? state.stopping : Boolean(state.running);
  fireOrStop($("inst-play"), running);
  $("inst-play").textContent = running ? stopLabel() : "Play";
  renderStatus();

  $("inst-pack").classList.toggle("hidden", !inst.modpack);
  if (inst.modpack) {
    $("inst-pack-badge").replaceChildren(badge(inst));
    $("inst-pack-meta").textContent = `${page.mods.length} mods · Version ${inst.modpack.versionNumber || "?"} · ${inst.modpack.projectId ? "From Modrinth" : "Imported from file"}`;
    const btn = $("inst-pack-update");
    const update = packUpdates.get(inst.id);
    btn.classList.toggle("hidden", !inst.modpack.projectId);
    btn.className = `${update ? "btn-primary" : "btn-ghost"} ${inst.modpack.projectId ? "" : "hidden"}`;
    btn.textContent = update ? `Update pack to ${update.versionNumber}` : "Check pack update";
  }
}

// Content: mods with update markers, and one-click "Update all".
async function loadPageMods() {
  const inst = pageInstance();
  if (!inst) return;
  if (!page.mods.length) $("inst-mods").replaceChildren(el("p", "empty", "Loading mods…"));
  const r = await api.listMods(inst.id);
  if (page.id !== inst.id) return;
  page.mods = r.ok ? r.mods : [];
  renderPageMods();
  renderInstancePage();
  if (!page.checked && inst.loader?.type && page.mods.some(m => m.projectId)) checkPageUpdates();
}

async function checkPageUpdates() {
  const id = page.id;
  page.checked = true;
  $("inst-update-status").textContent = "Checking for updates…";
  const r = await api.checkModUpdates(id);
  if (page.id !== id) return;
  if (!r.ok) {
    $("inst-update-status").textContent = "";
    if (!/wait/i.test(r.error)) toast(r.error, true);
    page.checked = false;
    return;
  }
  page.updates = r.updates;
  renderPageMods();
}

function renderPageMods() {
  const n = page.updates.length;
  $("inst-update-status").textContent = page.checked && !n && page.mods.length ? "All mods are up to date" : n ? `${n} outdated` : "";
  $("inst-update-all").classList.toggle("hidden", !n);
  $("inst-update-all").textContent = `Update all (${n})`;

  const q = page.filter.toLowerCase();
  const mods = page.mods.filter(m => !q || m.title.toLowerCase().includes(q) || m.file.toLowerCase().includes(q));
  const list = $("inst-mods");
  if (!page.mods.length) {
    const empty = el("div", "empty flex items-center justify-between gap-4");
    const go = el("button", "btn-primary", "Browse popular mods");
    go.addEventListener("click", () => $("inst-browse").click());
    empty.append(el("span", "", "No mods yet. Add one and the mod loader is set up for you."), go);
    list.replaceChildren(empty);
    return;
  }
  // Outdated mods first, so they're easy to spot.
  const updates = new Map(page.updates.map(u => [u.file, u]));
  mods.sort((a, b) => (updates.has(b.file) - updates.has(a.file)) || a.title.localeCompare(b.title));
  modRows(list, mods, updates, page.id, () => { page.checked = false; page.updates = []; loadPageMods(); });
  if (!mods.length) list.append(el("p", "empty", "No mods match your search."));
}

$("inst-mod-filter").addEventListener("input", e => { page.filter = e.target.value.trim(); renderPageMods(); });
$("inst-update-all").addEventListener("click", async () => {
  const btn = $("inst-update-all");
  btn.disabled = true;
  btn.textContent = "Updating…";
  const r = await api.updateAllMods(page.id);
  btn.disabled = false;
  if (!r.ok) { toast(r.error, true); renderPageMods(); return; }
  toast(r.updated.length ? `Updated ${r.updated.length} mod${r.updated.length === 1 ? "" : "s"}` : "All mods are already up to date");
  page.updates = [];
  page.checked = true;
  await loadPageMods();
  applyState(await api.getState());
});
$("inst-add-file").addEventListener("click", async () => {
  const r = await api.addModFiles(page.id);
  if (!r.ok) return toast(r.error, true);
  if (r.state) applyState(r.state);
  if (r.added.length) toast(`Added ${r.added.length} file${r.added.length === 1 ? "" : "s"}${r.loaderChanged ? ` · ${LOADER_LABEL[r.loader]} set up automatically` : ""}`);
  loadPageMods();
});
$("inst-browse").addEventListener("click", () => { modsView.instanceId = page.id; showView("mods"); setModsTab("browse"); });
$("inst-pack-update").addEventListener("click", async () => {
  const inst = pageInstance();
  const btn = $("inst-pack-update");
  btn.disabled = true;
  const update = packUpdates.get(inst.id);
  if (!update) {
    btn.textContent = "Checking…";
    const r = await api.checkModpackUpdate(inst.id);
    if (!r.ok) toast(r.error, true); else if (!r.update) toast(`${inst.name} is up to date`);
    packUpdates.set(inst.id, r.ok ? r.update : null);
  } else {
    btn.textContent = "Updating…";
    const r = await api.updateModpack(inst.id);
    if (!r.ok) toast(r.error, true);
    else { toast(`${inst.name} updated`); packUpdates.delete(inst.id); applyState(r.state); page.checked = false; loadPageMods(); }
  }
  btn.disabled = false;
  renderInstancePage();
});

// Files
const fmtSize = b => (b == null ? "" : b < 1024 ? `${b} B` : b < 1024 ** 2 ? `${(b / 1024).toFixed(1)} KB` : b < 1024 ** 3 ? `${(b / 1024 ** 2).toFixed(1)} MB` : `${(b / 1024 ** 3).toFixed(2)} GB`);
const fmtDate = ms => (ms ? new Date(ms).toLocaleString([], { dateStyle: "short", timeStyle: "short" }) : "");

async function loadFiles() {
  const id = page.id;
  const r = await api.listFiles(id, page.dir);
  if (page.id !== id) return;
  const crumbs = $("inst-crumbs");
  crumbs.replaceChildren();
  const parts = page.dir ? page.dir.split("/") : [];
  const crumb = (label, dir) => {
    const b = el("button", "crumb", label);
    b.addEventListener("click", () => { page.dir = dir; loadFiles(); });
    crumbs.append(b);
  };
  crumb(pageInstance()?.name || "Instance", "");
  parts.forEach((p, i) => { crumbs.append(el("span", "text-muted", "/")); crumb(p, parts.slice(0, i + 1).join("/")); });

  const list = $("inst-files");
  list.replaceChildren();
  if (!r.ok) return list.append(el("p", "empty", r.error));
  if (!r.entries.length) return list.append(el("p", "empty", "This folder is empty."));
  for (const f of r.entries) {
    const row = el("div", `file-row ${f.dir ? "is-dir" : ""}`);
    row.append(
      el("span", "truncate", `${f.dir ? "📁" : "📄"}  ${f.name}`),
      el("span", "text-xs text-muted", f.dir ? `${f.items} item${f.items === 1 ? "" : "s"}` : fmtSize(f.size)),
      el("span", "text-xs text-muted", fmtDate(f.modified))
    );
    const open = el("button", "btn-icon", "Open");
    open.addEventListener("click", async e => { e.stopPropagation(); const o = await api.openPath(id, f.path); if (!o.ok) toast(o.error, true); });
    row.append(open);
    if (f.dir) row.addEventListener("click", () => { page.dir = f.path; loadFiles(); });
    list.append(row);
  }
}
$("inst-files-refresh").addEventListener("click", loadFiles);
$("inst-files-open").addEventListener("click", () => api.openPath(page.id, page.dir));

// Worlds
async function loadWorlds() {
  const id = page.id;
  const r = await api.listWorlds(id);
  if (page.id !== id) return;
  const list = $("inst-worlds");
  list.replaceChildren();
  if (!r.ok) return list.append(el("p", "empty", r.error));
  if (!r.worlds.length) return list.append(el("p", "empty", "No worlds yet. Play this instance and create one."));
  for (const w of r.worlds) {
    const row = el("div", "row");
    const text = el("div", "flex-1 min-w-0");
    text.append(el("div", "text-sm font-medium truncate", w.name), el("div", "text-xs text-muted mt-0.5", `Last saved ${fmtDate(w.modified)} · ${fmtSize(w.size)}`));
    const open = el("button", "btn-ghost", "Open folder");
    open.addEventListener("click", () => api.openPath(id, w.path));
    row.append(el("span", "badge bg-white/5", "🌍"), text, open);
    list.append(row);
  }
}
$("inst-saves-open").addEventListener("click", () => api.openPath(page.id, "saves"));

// Logs
async function loadLog() {
  const id = page.id;
  const r = await api.latestLog(id);
  if (page.id !== id) return;
  const view = $("inst-log");
  if (!r.ok) { view.textContent = r.error; return; }
  view.textContent = r.text || "No log yet. Play this instance once and the game log appears here.";
  $("inst-log-meta").textContent = r.modified ? `latest.log · ${fmtDate(r.modified)}${r.truncated ? " · showing the end" : ""}` : "";
  view.scrollTop = view.scrollHeight;
}
$("inst-log-refresh").addEventListener("click", loadLog);
$("inst-log-open").addEventListener("click", () => api.openPath(page.id, "logs"));

// Header actions
$("inst-play").addEventListener("click", async () => {
  if (state.running === page.id) return stopGame();
  await select(page.id); launch(); });
$("inst-edit").addEventListener("click", () => openDialog(pageInstance()));
$("inst-more").addEventListener("click", e => { e.stopPropagation(); $("inst-menu").classList.toggle("hidden"); });
document.addEventListener("click", () => $("inst-menu").classList.add("hidden"));
document.querySelectorAll("[data-inst-action]").forEach(b => b.addEventListener("click", async () => {
  const inst = pageInstance();
  if (!inst) return;
  if (b.dataset.instAction === "folder") api.openFolder(inst.id);
  if (b.dataset.instAction === "export") exportInstance(inst);
  if (b.dataset.instAction === "delete") removeInstance(inst);
}));

async function exportInstance(inst) {
  toast(`Exporting ${inst.name}…`);
  const r = await api.exportInstance(inst.id);
  if (!r.ok) return toast(r.error, true);
  if (!r.canceled) toast(`Exported to ${r.file}`);
}

// ---- Mods ------------------------------------------------------------------

const modsView = { instanceId: null, tab: "installed", mods: [], updates: [], query: "", offset: 0, total: 0 };
const modsInstance = () => state.instances.find(i => i.id === modsView.instanceId) || selected();

const compact = n => Intl.NumberFormat("en", { notation: "compact" }).format(n);
function projectIcon(url, fallbackText) {
  if (url) {
    const img = el("img", "project-icon");
    img.src = url;
    img.alt = "";
    img.loading = "lazy";
    return img;
  }
  return el("span", "project-icon grid place-items-center text-sm text-muted", (fallbackText || "?").charAt(0).toUpperCase());
}
function debounce(fn, ms = 300) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

function renderModsInstancePicker() {
  const select = $("mods-instance");
  const current = modsInstance();
  select.replaceChildren(...state.instances.map(i => {
    const o = el("option", "", `${i.name} — ${i.version} · ${loaderText(i)}`);
    o.value = i.id;
    o.selected = i.id === current?.id;
    return o;
  }));
}
$("mods-instance").addEventListener("change", e => {
  modsView.instanceId = e.target.value;
  modsView.updates = [];
  modsView.offset = 0;
  refreshMods();
});

function setModsTab(tab) {
  modsView.tab = tab;
  document.querySelectorAll("[data-mods-tab]").forEach(t => t.classList.toggle("active", t.dataset.modsTab === tab));
  $("mods-search").classList.toggle("hidden", tab !== "browse");
  $("mods-installed-actions").classList.toggle("hidden", tab !== "installed");
  $("mods-list").classList.toggle("hidden", tab !== "installed");
  $("mods-results").classList.toggle("hidden", tab !== "browse");
  $("mods-popular").classList.toggle("hidden", tab !== "installed");
  $("mods-more").classList.add("hidden");
  refreshMods();
}
document.querySelectorAll("[data-mods-tab]").forEach(t => t.addEventListener("click", () => setModsTab(t.dataset.modsTab)));

async function refreshMods() {
  const inst = modsInstance();
  $("mods-no-instance").classList.toggle("hidden", !!inst);
  $("mods-panel").classList.toggle("hidden", !inst);
  if (!inst) return;
  modsView.instanceId = inst.id;

  const result = await api.listMods(inst.id);
  modsView.mods = result.ok ? result.mods : [];
  $("mods-count").textContent = modsView.mods.length ? String(modsView.mods.length) : "";
  if (modsView.tab === "installed") renderInstalledMods();
  else searchMods(false);
}

function renderInstalledMods() {
  const list = $("mods-list");
  list.replaceChildren();
  const updates = new Map(modsView.updates.map(u => [u.file, u]));
  $("mods-update-all").classList.toggle("hidden", !modsView.updates.length);
  $("mods-update-all").textContent = `Update ${modsView.updates.length} mod${modsView.updates.length === 1 ? "" : "s"}`;

  if (!modsView.mods.length) {
    list.append(el("p", "empty", "No mods yet. Pick one below, open Browse, or add .jar files you already have."));
    renderPopularMods();
    return;
  }
  renderPopularMods();
  modRows(list, modsView.mods, updates, modsView.instanceId, () => {
    modsView.updates = modsView.updates.filter(u => modsView.mods.some(m => m.file === u.file));
    refreshMods();
  });
}

/** Mod rows with enable toggle and remove; shared by the Mods page and the instance page. */
function modRows(list, mods, updates, instanceId, onChanged) {
  list.replaceChildren();
  for (const mod of mods) {
    const row = el("div", `row mod-row ${mod.enabled ? "" : "disabled"}`);
    const text = el("div", "flex-1 min-w-0");
    const title = el("div", "mod-title text-sm font-medium truncate");
    const update = updates.get(mod.file);
    if (update) title.append(el("span", "update-tag", "Update"));
    title.append(mod.title);
    text.append(title);
    const meta = el("div", "text-xs text-muted mt-0.5 truncate", mod.versionNumber ? `${mod.versionNumber} · ${mod.file}` : mod.file);
    if (update) meta.textContent = `${update.from || mod.versionNumber || "?"} → ${update.to} · ${mod.file}`;
    text.append(meta);

    const toggle = el("input", "toggle");
    toggle.type = "checkbox";
    toggle.checked = mod.enabled;
    toggle.title = mod.enabled ? "Disable" : "Enable";
    toggle.addEventListener("change", async () => {
      const r = await api.setModEnabled(instanceId, mod.file, toggle.checked);
      if (!r.ok) toast(r.error, true);
      onChanged();
    });
    const removeBtn = el("button", "btn-icon btn-danger", "Remove");
    removeBtn.addEventListener("click", async () => {
      if (!confirm(`Remove ${mod.title}?`)) return;
      const r = await api.removeMod(instanceId, mod.file);
      if (!r.ok) toast(r.error, true);
      onChanged();
    });
    const actions = el("div", "flex items-center gap-3");
    actions.append(toggle, removeBtn);
    row.append(projectIcon(mod.icon, mod.title), text, actions);
    list.append(row);
  }
}

/** Install button handler for a Modrinth mod card: asks which instance, installs, refreshes. */
function modInstaller(hit, inst, after) {
  return async button => {
    const place = await choosePlace(hit, "mod", inst.id);
    if (!place) return;
    button.disabled = true;
    button.textContent = "Installing…";
    const r = await api.installMod(place.instanceId, hit.project_id);
    button.disabled = false;
    button.textContent = "Add…";
    if (!r.ok) return toast(r.error, true);
    const what = r.installed.length > 1 ? r.installed.join(", ") : hit.title;
    const where = state.instances.find(i => i.id === place.instanceId)?.name || "instance";
    toast(r.loaderChanged ? `Added ${what} to ${where} · ${LOADER_LABEL[r.loader]} set up automatically` : `Added ${what} to ${where}`);
    if (r.state) applyState(r.state);
    if (place.instanceId !== inst.id) return;
    const listed = await api.listMods(inst.id);
    if (listed.ok) { modsView.mods = listed.mods; $("mods-count").textContent = String(listed.mods.length); }
    if (after) after();
  };
}

// Empty Installed tab: instead of a blank page, suggest the most popular mods for this version.
let popularFor = null;
async function renderPopularMods() {
  const inst = modsInstance();
  const box = $("mods-popular");
  const show = Boolean(inst && modsView.tab === "installed" && !modsView.mods.length);
  box.classList.toggle("hidden", !show);
  if (!show) return;
  $("mods-popular-title").textContent = `Popular for Minecraft ${inst.version}`;
  const key = `${inst.id}:${inst.version}:${inst.loader?.type || ""}`;
  if (popularFor === key) return;
  popularFor = key;
  const list = $("mods-popular-list");
  list.replaceChildren(el("p", "empty", "Finding popular mods…"));
  const loader = inst.modpack && inst.loader?.type ? inst.loader.type : null;
  const result = await api.search({ query: "", type: "mod", mc: inst.version, loader, limit: 6 });
  if (popularFor !== key) return;
  list.replaceChildren();
  if (!result.ok) { popularFor = null; list.append(el("p", "empty", "Couldn't reach Modrinth. Check your internet and open this page again.")); return; }
  for (const hit of result.hits.slice(0, 6)) list.append(projectRow(hit, { installed: false, installLabel: "Add…", onInstall: modInstaller(hit, inst, () => { popularFor = null; refreshMods(); }) }));
  if (!result.hits.length) list.append(el("p", "empty", `No mods on Modrinth for ${inst.version} yet.`));
}
$("mods-popular-all").addEventListener("click", () => setModsTab("browse"));

async function searchMods(append) {
  const inst = modsInstance();
  if (!inst) return;
  if (!append) modsView.offset = 0;
  // Once an instance has mods (or is a modpack) its loader is fixed, so only show mods that fit it.
  // Otherwise show every mod for this Minecraft version; installing one picks the loader automatically.
  const fixed = inst.loader?.type && (modsView.mods.length || inst.modpack) ? inst.loader.type : null;
  const loader = fixed === "quilt" ? ["quilt", "fabric"] : fixed;
  const list = $("mods-results");
  if (!append) list.replaceChildren(el("p", "empty", "Searching…"));
  const result = await api.search({ query: modsView.query, type: "mod", mc: inst.version, loader, offset: modsView.offset });
  if (!append) list.replaceChildren();
  if (!result.ok) { list.append(el("p", "empty", `Couldn't reach Modrinth: ${result.error}`)); return; }
  modsView.total = result.total_hits;
  modsView.offset += result.hits.length;

  const installed = new Set(modsView.mods.map(m => m.projectId).filter(Boolean));
  for (const hit of result.hits) list.append(projectRow(hit, { installed: installed.has(hit.project_id), installLabel: "Add…", onInstall: modInstaller(hit, inst) }));
  if (!result.hits.length && !append) list.append(el("p", "empty", fixed ? `No mods found for ${inst.version} with ${loaderText(inst)}.` : `No mods found for ${inst.version}.`));
  $("mods-more").classList.toggle("hidden", modsView.offset >= modsView.total);
}

// Hearth's own result card. Data comes from Modrinth; the presentation and the extra hints are Hearth's.
const HEAT = { potato: 1, low: 2, medium: 3, high: 4 };
const HEAT_LABEL = ["", "potato PCs", "low-end PCs", "mid-range PCs", "high-end PCs"];

/** How heavy a shader is, from its performance tags: { from, to } on a 1–4 scale, or null. */
function shaderHeat(categories = []) {
  const levels = categories.map(c => HEAT[c]).filter(Boolean);
  return levels.length ? { from: Math.min(...levels), to: Math.max(...levels) } : null;
}

function heatMeter({ from, to }) {
  const meter = el("span", "heat");
  for (let i = 1; i <= 4; i++) meter.append(el("span", `heat-cell ${i <= to ? "on" : ""} ${i < from ? "dim" : ""}`));
  const text = from === to ? `Made for ${HEAT_LABEL[to]}` : `Presets from ${HEAT_LABEL[from]} to ${HEAT_LABEL[to]}`;
  meter.title = text;
  const wrap = el("span", "flex items-center gap-2");
  wrap.append(meter, el("span", "text-[11px] text-muted", text));
  return wrap;
}

// ---- "Where should this go?" — pick the instance (and world, for datapacks) ----

const KIND_NOUN = { mod: "mod", shader: "shader", resourcepack: "resource pack", datapack: "datapack" };

/** Opens the picker; resolves to { instanceId, world } or null if cancelled. */
function choosePlace(hit, kind, defaultId) {
  return new Promise(resolve => {
    const dlg = $("place-dialog");
    let chosen = state.instances.find(i => i.id === defaultId)?.id || selected()?.id;
    $("place-icon").replaceChildren(projectIcon(hit.icon_url, hit.title));
    $("place-title").textContent = `Add ${hit.title}`;
    $("place-sub").textContent = `Choose where this ${KIND_NOUN[kind]} should go.`;

    const renderList = () => {
      $("place-instances").replaceChildren(...state.instances.map(inst => {
        const b = el("button", `place-option ${inst.id === chosen ? "active" : ""}`);
        b.type = "button";
        const text = el("span", "min-w-0");
        text.append(el("span", "block text-sm font-medium truncate", inst.name),
          el("span", "block text-[11px] text-muted", `${inst.version} · ${loaderText(inst)}${inst.modpack ? " · modpack" : ""}`));
        b.append(badge(inst), text);
        b.addEventListener("click", () => { chosen = inst.id; renderList(); loadWorlds(); });
        return b;
      }));
    };

    const updateHint = () => {
      $("place-world-hint").textContent = $("place-world").value === "*"
        ? "Works in every world, including ones you create later. Hearth sets up the mod loader if needed."
        : "Only this world gets it. Works on plain vanilla too.";
    };
    const loadWorlds = async () => {
      $("place-world-wrap").classList.toggle("hidden", kind !== "datapack");
      if (kind !== "datapack") return;
      const inst = state.instances.find(i => i.id === chosen);
      const r = await api.content.list(chosen, "datapack", null);
      const worlds = r.ok ? r.worlds : [];
      const opts = [["*", "Every world (installs the mod version)"], ...worlds.map(w => [w.name, w.name])];
      $("place-world").replaceChildren(...opts.map(([v, label]) => { const o = el("option", "", label); o.value = v; return o; }));
      $("place-world").value = inst?.loader?.type || !worlds.length ? "*" : worlds[0].name;
      updateHint();
    };
    $("place-world").onchange = updateHint;

    let done = false;
    const finish = value => { if (done) return; done = true; dlg.close(); resolve(value); };
    $("place-cancel").onclick = () => finish(null);
    $("place-ok").onclick = () => finish(chosen ? { instanceId: chosen, world: kind === "datapack" ? $("place-world").value : null } : null);
    dlg.onclose = () => finish(null); // Esc

    renderList();
    loadWorlds();
    dlg.showModal();
  });
}

function projectRow(hit, { installed, onInstall, installLabel = "Install" }) {
  const card = el("div", "find-card card");
  const top = el("div", "flex items-start gap-3");
  const text = el("div", "flex-1 min-w-0");
  text.append(el("div", "text-sm font-semibold truncate", hit.title), el("div", "text-[11px] text-muted truncate", `by ${hit.author} · ${compact(hit.downloads)} installs`));
  top.append(projectIcon(hit.icon_url, hit.title), text);
  card.append(top, el("p", "text-xs text-slate-300 mt-3 line-clamp-2 flex-1", hit.description));

  const hints = el("div", "flex flex-wrap items-center gap-2 mt-3 min-h-[18px]");
  const heat = hit.project_type === "shader" || (hit.categories || []).some(c => c in HEAT) ? shaderHeat(hit.categories) : null;
  if (heat) hints.append(heatMeter(heat));
  if ((hit.categories || []).includes("worldgen")) hints.append(el("span", "hint-tag", "World gen · add before creating a world"));
  card.append(hints);

  const button = el("button", `${installed ? "btn-ghost" : "btn-primary"} w-full mt-3`, installed ? "Installed" : installLabel);
  button.disabled = installed;
  button.addEventListener("click", () => onInstall(button));
  card.append(button);
  return card;
}

$("mods-search").addEventListener("input", debounce(e => { modsView.query = e.target.value.trim(); searchMods(false); }));
$("mods-more").addEventListener("click", () => (modsView.tab === "browse" ? searchMods(true) : null));
$("mods-add-file").addEventListener("click", async () => {
  const r = await api.addModFiles(modsView.instanceId);
  if (!r.ok) return toast(r.error, true);
  if (r.state) applyState(r.state);
  if (r.added.length) toast(`Added ${r.added.length} file${r.added.length === 1 ? "" : "s"}${r.loaderChanged ? ` · ${LOADER_LABEL[r.loader]} set up automatically` : ""}`);
  refreshMods();
});
$("mods-check-updates").addEventListener("click", async () => {
  const r = await api.checkModUpdates(modsView.instanceId);
  if (!r.ok) return toast(r.error, true);
  modsView.updates = r.updates;
  toast(r.updates.length ? `${r.updates.length} update${r.updates.length === 1 ? "" : "s"} available` : "All mods are up to date");
  renderInstalledMods();
});
$("mods-update-all").addEventListener("click", async () => {
  const r = await api.updateMods(modsView.instanceId, modsView.updates);
  if (!r.ok) return toast(r.error, true);
  toast("Mods updated");
  modsView.updates = [];
  refreshMods();
});

// ---- Modpacks --------------------------------------------------------------

const packsSearch = { query: "", offset: 0, total: 0, loaded: false };
const packUpdates = new Map(); // instanceId -> update | null

function renderInstalledPacks() {
  const packs = state.instances.filter(i => i.modpack);
  $("installed-packs-wrap").classList.toggle("hidden", !packs.length);
  const list = $("installed-packs");
  list.replaceChildren();
  for (const inst of packs) {
    const row = el("div", "row");
    const text = el("div", "flex-1 min-w-0");
    text.append(el("div", "text-sm font-medium truncate", inst.name));
    text.append(el("div", "text-xs text-muted mt-0.5", `Version ${inst.modpack.versionNumber || "?"} · Minecraft ${inst.version} · ${loaderText(inst)}`));

    const actions = el("div", "flex items-center gap-2");
    const update = packUpdates.get(inst.id);
    if (inst.modpack.projectId) {
      const btn = el("button", update ? "btn-primary" : "btn-ghost", update ? `Update to ${update.versionNumber}` : "Check for update");
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        if (!update) {
          btn.textContent = "Checking…";
          const r = await api.checkModpackUpdate(inst.id);
          if (!r.ok) toast(r.error, true);
          else if (!r.update) toast(`${inst.name} is up to date`);
          packUpdates.set(inst.id, r.ok ? r.update : null);
        } else {
          btn.textContent = "Updating…";
          const r = await api.updateModpack(inst.id);
          if (!r.ok) toast(r.error, true);
          else { toast(`${inst.name} updated`); packUpdates.delete(inst.id); applyState(r.state); return; }
        }
        renderInstalledPacks();
      });
      actions.append(btn);
    } else {
      actions.append(el("span", "text-xs text-muted", "Imported from file"));
    }
    const play = el("button", "btn-ghost", "Play");
    play.addEventListener("click", async () => { await select(inst.id); showView("play"); launch(); });
    actions.append(play);
    row.append(badge(inst), text, actions);
    list.append(row);
  }
}

async function searchPacks(append = false) {
  packsSearch.loaded = true;
  if (!append) packsSearch.offset = 0;
  const list = $("packs-results");
  if (!append) list.replaceChildren(el("p", "empty", "Searching…"));
  const result = await api.search({ query: packsSearch.query, type: "modpack", offset: packsSearch.offset });
  if (!append) list.replaceChildren();
  if (!result.ok) { list.append(el("p", "empty", `Couldn't reach Modrinth: ${result.error}`)); packsSearch.loaded = false; return; }
  packsSearch.total = result.total_hits;
  packsSearch.offset += result.hits.length;

  const installed = new Set(state.instances.map(i => i.modpack?.projectId).filter(Boolean));
  for (const hit of result.hits) list.append(projectRow(hit, {
    installed: installed.has(hit.project_id),
    onInstall: async button => {
      button.disabled = true;
      button.textContent = "Installing…";
      const r = await api.installModpack(hit.project_id);
      if (!r.ok) { toast(r.error, true); button.disabled = false; button.textContent = "Install"; return; }
      button.textContent = "Installed";
      applyState(r.state);
      toast(`${hit.title} installed — it's now your selected instance`);
    }
  }));
  if (!result.hits.length && !append) list.append(el("p", "empty", "No modpacks found."));
  $("packs-more").classList.toggle("hidden", packsSearch.offset >= packsSearch.total);
}
$("packs-search").addEventListener("input", debounce(e => { packsSearch.query = e.target.value.trim(); searchPacks(); }));
$("packs-more").addEventListener("click", () => searchPacks(true));
async function importPack() {
  const r = await api.importModpack();
  if (!r.ok) return toast(r.error, true);
  if (r.canceled) return;
  applyState(r.state);
  toast("Pack imported — it's now your selected instance");
}
$("modpack-import").addEventListener("click", importPack);

// ---- Shaders, resource packs, datapacks ----------------------------------------

const PACK_KINDS = {
  shader: { noun: "shader", intro: "Shaders change how light, shadows and water look. Hearth adds Iris and Sodium for you — no setup." },
  resourcepack: { noun: "resource pack", intro: "Resource packs change textures, sounds and models. Turn them on in the game under Options → Resource Packs." },
  datapack: { noun: "datapack", intro: "Datapacks add new structures, biomes and mechanics. \"Every world\" installs the mod version so it works in new worlds too." }
};
const packsView = { kind: "shader", instanceId: null, query: "", offset: 0, total: 0, items: [], active: null, worlds: [], target: null };
const packsInstance = () => state.instances.find(i => i.id === packsView.instanceId) || selected();

function renderPacksPicker() {
  const select = $("extras-instance");
  const current = packsInstance();
  select.replaceChildren(...state.instances.map(i => {
    const o = el("option", "", `${i.name} — ${i.version} · ${loaderText(i)}`);
    o.value = i.id;
    o.selected = i.id === current?.id;
    return o;
  }));
}
$("extras-instance").addEventListener("change", e => { packsView.instanceId = e.target.value; packsView.target = null; loadPacksView(); });
document.querySelectorAll("[data-packs-kind]").forEach(t => t.addEventListener("click", () => {
  packsView.kind = t.dataset.packsKind;
  document.querySelectorAll("[data-packs-kind]").forEach(x => x.classList.toggle("active", x === t));
  loadPacksView();
}));
$("extras-target").addEventListener("change", e => { packsView.target = e.target.value; loadPacksInstalled(); });
$("extras-search").addEventListener("input", debounce(e => { packsView.query = e.target.value.trim(); searchPackContent(false); }));
$("extras-results-more").addEventListener("click", () => searchPackContent(true));

async function loadPacksView() {
  const inst = packsInstance();
  renderPacksPicker();
  $("extras-intro").textContent = PACK_KINDS[packsView.kind].intro;
  if (!inst) {
    $("extras-installed").replaceChildren(el("p", "empty", "Create an instance first."));
    $("extras-results").replaceChildren();
    return;
  }
  packsView.instanceId = inst.id;
  await loadPacksInstalled();
  searchPackContent(false);
}

/** Datapack target: "*" = every world (as a mod), or one world's folder name. */
function renderPackTarget() {
  const isData = packsView.kind === "datapack";
  $("extras-target-wrap").classList.toggle("hidden", !isData);
  if (!isData) return;
  const inst = packsInstance();
  const options = [["*", "Every world (as a mod)"], ...packsView.worlds.map(w => [w.name, `World: ${w.name}`])];
  // Default: every world when the instance already runs a mod loader or has no worlds yet.
  if (!packsView.target || !options.some(([v]) => v === packsView.target)) {
    packsView.target = inst?.loader?.type || !packsView.worlds.length ? "*" : packsView.worlds[0].name;
  }
  $("extras-target").replaceChildren(...options.map(([v, label]) => {
    const o = el("option", "", label);
    o.value = v;
    o.selected = v === packsView.target;
    return o;
  }));
}

async function loadPacksInstalled() {
  const inst = packsInstance();
  const kind = packsView.kind;
  const list = $("extras-installed");
  // Worlds are needed for the datapack picker before listing.
  const first = await api.content.list(inst.id, kind, null);
  packsView.worlds = first.ok ? first.worlds : [];
  renderPackTarget();
  const world = kind === "datapack" ? packsView.target : null;
  const r = kind === "datapack" && world !== "*" ? await api.content.list(inst.id, kind, world) : first;
  if (packsView.kind !== kind) return;
  list.replaceChildren();
  if (!r.ok) return list.append(el("p", "empty", r.error));
  packsView.items = kind === "datapack" && world === "*" ? [] : r.items;
  packsView.active = r.active;
  if (kind === "datapack" && world === "*") {
    list.append(el("p", "empty", "Datapacks for every world are installed as mods — find them on the instance page with your other mods."));
    return;
  }
  if (!packsView.items.length) {
    list.append(el("p", "empty", kind === "datapack" ? `No datapacks in ${world} yet.` : `No ${PACK_KINDS[kind].noun}s installed yet.`));
    return;
  }
  for (const item of packsView.items) {
    const row = el("div", "row");
    const text = el("div", "flex-1 min-w-0");
    const title = el("div", "text-sm font-medium truncate");
    if (kind === "shader" && packsView.active === item.file) title.append(el("span", "update-tag", "In use"));
    title.append(item.title);
    text.append(title, el("div", "text-xs text-muted mt-0.5 truncate", [item.versionNumber, item.file].filter(Boolean).join(" · ")));
    const actions = el("div", "flex items-center gap-2");
    if (kind === "shader") {
      const inUse = packsView.active === item.file;
      const use = el("button", inUse ? "btn-ghost" : "btn-primary", inUse ? "Turn off" : "Use");
      use.addEventListener("click", async () => {
        const x = await api.content.useShader(inst.id, inUse ? null : item.file);
        if (!x.ok) return toast(x.error, true);
        toast(inUse ? "Shaders turned off" : `${item.title} will be used next time you play`);
        loadPacksInstalled();
      });
      actions.append(use);
    }
    const remove = el("button", "btn-icon btn-danger", "Remove");
    remove.addEventListener("click", async () => {
      if (!confirm(`Remove ${item.title}?`)) return;
      const x = await api.content.remove(inst.id, kind, item.file, world);
      if (!x.ok) toast(x.error, true);
      loadPacksInstalled();
      searchPackContent(false);
    });
    actions.append(remove);
    row.append(projectIcon(item.icon, item.title), text, actions);
    list.append(row);
  }
}

async function searchPackContent(append) {
  const inst = packsInstance();
  if (!inst) return;
  const kind = packsView.kind;
  if (!append) packsView.offset = 0;
  const list = $("extras-results");
  if (!append) list.replaceChildren(el("p", "empty", "Searching…"));
  const r = await api.search({ query: packsView.query, type: kind, mc: inst.version, offset: packsView.offset });
  if (packsView.kind !== kind) return;
  if (!append) list.replaceChildren();
  if (!r.ok) return list.append(el("p", "empty", `Couldn't reach Modrinth: ${r.error}`));
  packsView.total = r.total_hits;
  packsView.offset += r.hits.length;
  const have = new Set(packsView.items.map(i => i.projectId).filter(Boolean));
  for (const hit of r.hits) {
    list.append(projectRow(hit, {
      installed: have.has(hit.project_id),
      installLabel: "Add…",
      onInstall: async button => {
        const place = await choosePlace(hit, kind, inst.id);
        if (!place) return;
        button.disabled = true;
        button.textContent = "Installing…";
        const x = await api.content.install(place.instanceId, kind, hit.project_id, place.world);
        button.disabled = false;
        button.textContent = "Add…";
        if (!x.ok) return toast(x.error, true);
        if (x.state) applyState(x.state);
        const where = state.instances.find(i => i.id === place.instanceId)?.name || "instance";
        const extra = x.loaderChanged ? ` · ${LOADER_LABEL[x.loaderChanged]} set up automatically` : "";
        toast(kind === "shader" ? `${x.title} added to ${where} and switched on${extra}` : `Added ${x.title} to ${where}${extra}`);
        // Show the instance it went into, so the player sees it under Installed.
        packsView.instanceId = place.instanceId;
        if (kind === "datapack") packsView.target = place.world;
        loadPacksInstalled().then(renderPacksPicker);
      }
    }));
  }
  if (!r.hits.length && !append) list.append(el("p", "empty", `No ${PACK_KINDS[kind].noun}s found for ${inst.version}.`));
  $("extras-results-more").classList.toggle("hidden", packsView.offset >= packsView.total);
}

// ---- Edition: Java or Bedrock ------------------------------------------------

const JAVA_VIEWS = new Set(["play", "instances", "instance", "mods", "packs", "modpacks"]);
const BEDROCK_VIEWS = new Set(["bedrock", "bedrock-worlds", "bedrock-addons"]);
const edition = () => (state.settings.edition === "bedrock" ? "bedrock" : "java");

function renderEdition() {
  const ed = edition();
  document.querySelectorAll("[data-edition-pick]").forEach(b => b.classList.toggle("active", b.dataset.editionPick === ed));
  document.querySelectorAll("[data-edition]").forEach(b => b.classList.toggle("hidden", b.dataset.edition !== ed));
  $("edition-subtitle").textContent = ed === "bedrock" ? "Minecraft: Bedrock Edition" : "Minecraft: Java Edition";
  // Leave a page that belongs to the other edition.
  if ((ed === "bedrock" && JAVA_VIEWS.has(currentView)) || (ed === "java" && BEDROCK_VIEWS.has(currentView))) {
    showView(ed === "bedrock" ? "bedrock" : "play");
  }
}
document.querySelectorAll("[data-edition-pick]").forEach(b => b.addEventListener("click", async () => {
  if (b.dataset.editionPick === edition()) return;
  const next = await api.saveSettings({ edition: b.dataset.editionPick });
  state.settings = next.settings;
  renderEdition();
}));

// ---- Bedrock -----------------------------------------------------------------

const br = api.bedrock;
const bedrockState = { status: null, open: null }; // open: world dir whose backups are showing

async function loadBedrock() {
  const r = await br.status();
  if (!r.ok) return toast(r.error, true);
  bedrockState.status = r;
  const { place, installed, platform, running } = r;
  const chips = $("bedrock-chips");
  chips.replaceChildren(
    el("span", "chip", platform === "win32" ? "Windows" : platform === "linux" ? "Linux · mcpelauncher" : platform),
    el("span", `chip ${installed ? "" : "text-amber-300"}`, installed ? "Game found" : "Game not found"),
    el("span", `chip ${place.found ? "" : "text-amber-300"}`, place.found ? `Data: ${place.label}` : "Data folder not found")
  );
  if (running) chips.append(el("span", "chip text-ember-300", "Running"));
  $("bedrock-play").disabled = !installed;
  $("bedrock-open").disabled = !place.found;

  const missing = !installed || !place.found;
  $("bedrock-missing").classList.toggle("hidden", !missing);
  if (missing) {
    $("bedrock-missing-text").textContent = platform === "win32"
      ? (!installed
        ? "Install Minecraft for Windows from the Microsoft Store or the Xbox app and open it once. Hearth will find it automatically."
        : "Bedrock is installed but its worlds folder wasn't found. Open the game once, or choose the com.mojang folder yourself.")
      : platform === "linux"
        ? "Bedrock has no official Linux version. Install mcpelauncher (it runs the Android version you own on Google Play), open it once, then check again."
        : "Bedrock isn't supported on this system.";
  }
  const [worlds, packs] = await Promise.all([br.worlds(), br.packs()]);
  $("bedrock-world-count").textContent = worlds.ok ? `${worlds.worlds.length} world${worlds.worlds.length === 1 ? "" : "s"}` : "—";
  $("bedrock-pack-count").textContent = packs.ok ? `${packs.packs.length} pack${packs.packs.length === 1 ? "" : "s"}` : "—";
}

$("bedrock-play").addEventListener("click", async () => {
  const r = await br.launch();
  if (!r.ok) return toast(r.error, true);
  toast("Starting Minecraft Bedrock…");
  setTimeout(loadBedrock, 8000);
});
$("bedrock-open").addEventListener("click", () => br.open());
$("bedrock-recheck").addEventListener("click", loadBedrock);
$("bedrock-choose").addEventListener("click", async () => {
  const r = await br.chooseFolder();
  if (!r.ok) return toast(r.error, true);
  if (r.canceled) return;
  state.settings = r.state.settings;
  toast("Bedrock folder saved");
  loadBedrock();
});

async function loadBedrockWorlds() {
  const list = $("bedrock-worlds");
  const r = await br.worlds();
  list.replaceChildren();
  if (!r.ok) return list.append(el("p", "empty", r.error));
  if (!r.worlds.length) return list.append(el("p", "empty", "No Bedrock worlds found. Create one in the game, or import a .mcworld file."));
  for (const w of r.worlds) {
    const wrap = el("div");
    const row = el("div", "row");
    const icon = el("img", "world-icon");
    icon.alt = "";
    icon.src = w.icon || emblem(w.folder);
    if (!w.icon) icon.classList.add("pixel-img");
    const text = el("div", "flex-1 min-w-0");
    text.append(el("div", "text-sm font-medium truncate", w.name), el("div", "text-xs text-muted mt-0.5", `Last saved ${fmtDate(w.modified)} · ${fmtSize(w.size)}`));
    const actions = el("div", "flex items-center gap-1");
    const act = (label, fn, cls = "btn-icon") => { const b = el("button", cls, label); b.addEventListener("click", fn); actions.append(b); return b; };
    act("Back up", async () => {
      const x = await br.backup(w.dir);
      if (!x.ok) return toast(x.error, true);
      toast(`Backed up ${w.name}`);
      bedrockState.open = w.dir;
      loadBedrockWorlds();
    });
    act(bedrockState.open === w.dir ? "Hide backups" : "Backups", () => { bedrockState.open = bedrockState.open === w.dir ? null : w.dir; loadBedrockWorlds(); });
    act("Export", async () => {
      const x = await br.exportWorld(w.dir, w.name);
      if (!x.ok) return toast(x.error, true);
      if (!x.canceled) toast(`Exported to ${x.file}`);
    });
    act("Folder", () => br.open(w.dir));
    row.append(icon, text, actions);
    wrap.append(row);
    if (bedrockState.open === w.dir) wrap.append(await backupList(w));
    list.append(wrap);
  }
}

async function backupList(w) {
  const box = el("div", "backup-list");
  const r = await br.backups(w.dir);
  if (!r.ok) { box.append(el("p", "text-xs text-muted", r.error)); return box; }
  if (!r.backups.length) { box.append(el("p", "text-xs text-muted", "No backups yet — press Back up before changing this world.")); return box; }
  for (const b of r.backups) {
    const row = el("div", "snap");
    const text = el("div", "flex-1 min-w-0");
    text.append(el("div", "text-xs font-medium truncate", b.label), el("div", "text-[11px] text-muted", `${fmtDate(b.created)} · ${fmtSize(b.size)}`));
    const back = el("button", "link", "Roll back");
    back.addEventListener("click", async () => {
      if (!confirm(`Roll "${w.name}" back to ${fmtDate(b.created)}?\n\nClose Minecraft first. The world as it is now is backed up before rolling back.`)) return;
      const x = await br.restore(w.dir, b.id);
      if (!x.ok) return toast(x.error, true);
      toast(`${w.name} rolled back`);
      loadBedrockWorlds();
    });
    const del = el("button", "btn-icon btn-danger", "✕");
    del.title = "Delete backup";
    del.addEventListener("click", async () => {
      if (!confirm("Delete this backup?")) return;
      const x = await br.deleteBackup(w.dir, b.id);
      if (!x.ok) toast(x.error, true);
      loadBedrockWorlds();
    });
    row.append(text, back, del);
    box.append(row);
  }
  return box;
}

$("bedrock-import").addEventListener("click", async () => {
  const r = await br.importWorld();
  if (!r.ok) return toast(r.error, true);
  if (r.canceled) return;
  toast("World imported");
  loadBedrockWorlds();
});

async function loadBedrockPacks() {
  const list = $("bedrock-packs");
  const r = await br.packs();
  list.replaceChildren();
  if (!r.ok) return list.append(el("p", "empty", r.error));
  if (!r.packs.length) return list.append(el("p", "empty", "No add-ons yet. Press Add add-on… and pick a .mcpack or .mcaddon file."));
  for (const p of r.packs) {
    const row = el("div", "row");
    const text = el("div", "flex-1 min-w-0");
    text.append(el("div", "text-sm font-medium truncate", p.name),
      el("div", "text-xs text-muted mt-0.5 truncate", [p.type, p.version && `v${p.version}`, p.description].filter(Boolean).join(" · ")));
    const remove = el("button", "btn-icon btn-danger", "Remove");
    remove.addEventListener("click", async () => {
      if (!confirm(`Remove ${p.name}?\n\nWorlds that use it will open without it.`)) return;
      const x = await br.removePack(p.dir);
      if (!x.ok) toast(x.error, true);
      loadBedrockPacks();
    });
    row.append(projectIcon(p.icon, p.name), text, remove);
    list.append(row);
  }
}

$("bedrock-add-addon").addEventListener("click", async () => {
  const r = await br.installAddon();
  if (!r.ok) return toast(r.error, true);
  if (r.canceled) return;
  toast(`Installed ${r.installed.map(p => p.name).join(", ")}`);
  loadBedrockPacks();
});

// ---- Updates -----------------------------------------------------------------

let pendingUpdate = null;

async function checkForUpdate() {
  const res = await api.updates.check();
  if (!res.ok || !res.available) return;
  if (localStorage.getItem("hearth.skipUpdate") === res.version && !pendingUpdate) return; // "Later" for this version
  pendingUpdate = res;
  $("update-title").textContent = `Hearth ${res.version} is ready`;
  $("update-text").textContent = res.canInstall
    ? `You have ${res.current}. Updating takes a minute — Hearth reopens by itself.`
    : `You have ${res.current}. Download the new version and install it over this one — your instances stay.`;
  $("update-go").textContent = res.canInstall ? "Update now" : "Download";
  $("update-go").disabled = false;
  $("update-bar").classList.remove("hidden");
}

$("update-go").addEventListener("click", async () => {
  if (!pendingUpdate) return;
  if (!pendingUpdate.canInstall) { api.updates.open(pendingUpdate.downloadUrl); return; }
  $("update-go").disabled = true;
  $("update-go").textContent = "Downloading…";
  const res = await api.updates.install();
  if (res.ok) { $("update-text").textContent = "Installing — Hearth will reopen in a moment."; return; }
  toast(res.error || "Update failed", true);
  $("update-go").disabled = false;
  $("update-go").textContent = "Try again";
});
api.updates.onProgress(pct => { $("update-go").textContent = `Downloading ${pct}%`; });
$("update-later").addEventListener("click", () => {
  if (pendingUpdate) localStorage.setItem("hearth.skipUpdate", pendingUpdate.version);
  $("update-bar").classList.add("hidden");
});

// ---- Startup ---------------------------------------------------------------

(async function init() {
  const info = await api.info();
  $("app-version").textContent = `v${info.version}`;
  $("game-root").textContent = info.gameRoot;
  $("memory").max = Math.max(2, Math.min(32, info.totalMemoryGb));

  applyState(await api.getState());
  renderSettings();

  const [versions, accounts] = await Promise.all([api.listVersions(), api.accounts.list()]);
  if (accounts.ok) applyAccounts(accounts);
  if (versions.ok) {
    state.versions = versions.versions;
    state.latest = versions.latest;
    if (!state.instances.length) {
      const result = await api.saveInstance({ name: "Latest release", version: versions.latest.release, versionType: "release" });
      if (result.ok) Object.assign(state, result.state);
    }
  } else {
    toast("Couldn't load Minecraft versions — are you online?", true);
  }
  render();
  checkForUpdate();
  setInterval(checkForUpdate, 6 * 60 * 60 * 1000); // and every 6 hours while open
})();

// Home banner scene: animates only while Home is on screen and no game is running.
HearthScene.mount($("hero"), () => currentView === "play" && !state.running);
refreshRecent();
