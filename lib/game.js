// Prepares Java + game files and starts Minecraft for one instance.
const fs = require("fs");
const path = require("path");
const { Client } = require("minecraft-launcher-core");
const versions = require("./versions");
const { ensureJava } = require("./java");
const loaders = require("./loaders");

const PROGRESS_LABELS = {
  assets: "Downloading assets",
  "assets-copy": "Copying legacy assets",
  natives: "Downloading native libraries",
  classes: "Downloading libraries",
  "classes-custom": "Downloading libraries",
  "version-jar": "Downloading game"
};

/**
 * @param {object} o
 * @param {string} o.root       shared folder for versions, libraries, assets and Java runtimes
 * @param {object} o.instance   { id, version, versionType, loader }
 * @param {object} o.settings   { memoryGb, javaPath }
 * @param {object} o.auth       MCLC authorization object
 * @param {object} [o.join]   { address } to go straight into a server (Join a friend)
 * @param {string} [o.world]  world folder name to open straight away (Minecraft 1.20+)
 * @param {object} o.on         { log(line), progress({label, done, total}), exit(code) }
 * @param {Function} [o.cancelled]  true once the player pressed Stop; checked between steps
 * @returns the spawned game process
 */
async function launchGame({ root, instance, settings, auth, on, join, world, cancelled = () => false }) {
  const checkStopped = () => { if (cancelled()) throw new Error("Stopped"); };
  const id = instance.version;
  const gameDir = path.join(root, "instances", instance.id);
  fs.mkdirSync(gameDir, { recursive: true });

  on.progress({ label: "Reading version info" });
  const entry = await versions.findVersion(root, id);
  const versionJson = await versions.getVersionJson(root, id);
  const requirement = versionJson.javaVersion || { component: "jre-legacy", majorVersion: 8 };

  let javaPath = settings.javaPath;
  if (javaPath) {
    on.log(`Using custom Java: ${javaPath}`);
  } else {
    on.log(`Minecraft ${id} needs Java ${requirement.majorVersion} (${requirement.component}).`);
    javaPath = await ensureJava(path.join(root, "runtimes"), requirement, on.progress);
    if (!javaPath) {
      javaPath = "java";
      on.log(`Mojang has no Java ${requirement.majorVersion} build for this computer; trying the system "java".`);
    }
  }

  checkStopped();
  const overrides = { gameDirectory: gameDir, cwd: gameDir, maxSockets: 8 };
  const customArgs = [];

  let custom;
  if (instance.loader?.type) {
    on.progress({ label: `Preparing ${loaders.LOADERS[instance.loader.type] || instance.loader.type}` });
    custom = await loaders.installLoader({
      root, mc: id, loader: instance.loader.type, loaderVersion: instance.loader.version, javaPath, log: on.log
    });
    customArgs.push(...loaders.loaderJvmArgs(root, custom));
    on.log(`Using ${custom}`);
  }
  // The launch library reads the second number of "1.x.y" to pick log/native/mac settings,
  // which misreads year-based versions such as 26.4. Supply those settings explicitly.
  if (versions.isYearVersion(id)) {
    const logConfig = path.join(root, "log4j2-modern.xml");
    fs.copyFileSync(path.join(__dirname, "..", "resources", "log4j2.xml"), logConfig);
    overrides.logj4ConfigurationFile = logConfig;
    if (process.platform === "darwin") customArgs.push("-XstartOnFirstThread");
  }

  // Boost may give one instance its own amount; otherwise the global setting is used.
  const memory = Math.max(1, instance.memoryGb || settings.memoryGb);
  const client = new Client();
  let failure = null;
  client.on("debug", line => {
    line = String(line);
    const m = line.match(/(?:Failed to start|Couldn't start Minecraft) due to:? (.*?)(?:, closing\.\.\.)?$/);
    if (m) failure = m[1];
    on.log(line);
  });
  client.on("data", line => on.log(String(line).trimEnd()));
  client.on("progress", ({ type, task, total }) => on.progress({ label: PROGRESS_LABELS[type] || `Preparing ${type}`, done: task, total }));
  client.on("close", code => on.exit(code));

  // Minecraft 1.20 (June 2023) replaced --server/--port with --quickPlayMultiplayer.
  let quickPlay;
  if (join?.address) {
    const modern = !versionJson.releaseTime || versionJson.releaseTime >= "2023-06-01" || versions.isYearVersion(id);
    const [host, port] = join.address.split(":");
    quickPlay = modern
      ? { type: "multiplayer", identifier: `${host}:${port || 25565}` }
      : { type: "legacy", identifier: `${host}:${port || 25565}` };
    on.log(`Joining ${host} as soon as the game starts.`);
  }
  if (world && !quickPlay) {
    quickPlay = { type: "singleplayer", identifier: world };
    on.log(`Opening the world "${world}" as soon as the game starts.`);
  }

  // Linux + IBus: Minecraft (GLFW) receives the key that opens chat twice, so
  // "/" gives "//" and "T" types a stray "t". The game is started with these
  // env vars (inherited), which keep IBus out of the game only.
  if (process.platform === "linux") {
    process.env.XMODIFIERS = "@im=none";
    process.env.GLFW_IM_MODULE = "none";
  }

  checkStopped();
  on.progress({ label: "Checking game files" });
  const child = await client.launch({
    root,
    authorization: auth,
    version: { number: id, type: entry.type, custom },
    javaPath,
    memory: { max: `${memory}G`, min: `${Math.min(1, memory)}G` },
    overrides,
    customArgs,
    quickPlay,
    timeout: 120000
  });
  if (!child) throw new Error(failure || "Minecraft could not be started. See the console for details.");
  return child;
}

module.exports = { launchGame };
