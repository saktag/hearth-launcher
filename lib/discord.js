// Discord Rich Presence over Discord's local IPC socket — no extra library.
// Shows "Playing Hearth" with what you're doing; keeps retrying quietly if Discord isn't open.
// Protocol: frames of [int32 LE opcode][int32 LE length][JSON]. 0 = handshake, 1 = command, 2 = close.
const net = require("net");
const fs = require("fs");
const path = require("path");
const os = require("os");

const RETRY_MS = 15000;

/** Every place Discord may have put its socket (normal, Snap, Flatpak, Vesktop), or Windows pipes. */
function socketPaths() {
  if (process.platform === "win32") return Array.from({ length: 10 }, (_, i) => `\\\\?\\pipe\\discord-ipc-${i}`);
  const bases = [process.env.XDG_RUNTIME_DIR, process.env.TMPDIR, process.env.TMP, process.env.TEMP, "/tmp", os.tmpdir()].filter(Boolean);
  const subdirs = ["", "snap.discord", "snap.discord-canary", "app/com.discordapp.Discord", "app/com.discordapp.DiscordCanary", ".flatpak/dev.vencord.Vesktop/xdg-run", "app/dev.vencord.Vesktop"];
  const found = [];
  for (const base of new Set(bases)) {
    for (const sub of subdirs) {
      for (let i = 0; i < 10; i++) {
        const p = path.join(base, sub, `discord-ipc-${i}`);
        if (fs.existsSync(p)) found.push(p);
      }
    }
  }
  return found;
}

function encode(op, data) {
  const json = Buffer.from(JSON.stringify(data));
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(json.length, 4);
  return Buffer.concat([head, json]);
}

class Presence {
  constructor({ clientId, log = () => {} }) {
    this.clientId = clientId;
    this.log = log;
    this.socket = null;
    this.ready = false;
    this.activity = null; // what we want shown; re-sent after reconnecting
    this.enabled = true;
    this.timer = null;
    this.warned = false;
  }

  start() {
    if (!this.clientId) {
      this.log("Discord status is off: no Discord application ID set yet.");
      return;
    }
    this.connect();
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) this.send(null);
    else this.send(this.activity);
  }

  /** activity: Discord activity object, or null to clear. */
  set(activity) {
    this.activity = activity;
    if (this.enabled) this.send(activity);
  }

  send(activity) {
    if (!this.ready) return;
    this.socket.write(encode(1, { cmd: "SET_ACTIVITY", args: { pid: process.pid, activity: activity || null }, nonce: `${Date.now()}${Math.random()}` }));
  }

  async connect() {
    if (this.socket || !this.clientId) return;
    for (const p of socketPaths()) {
      if (await this.tryPath(p)) return;
    }
    this.retry();
  }

  tryPath(p) {
    return new Promise(resolve => {
      const socket = net.createConnection(p);
      let buffer = Buffer.alloc(0);
      let settled = false;
      const done = ok => { if (!settled) { settled = true; resolve(ok); } };

      socket.once("connect", () => {
        this.socket = socket;
        socket.write(encode(0, { v: 1, client_id: this.clientId }));
      });
      socket.on("data", chunk => {
        buffer = Buffer.concat([buffer, chunk]);
        while (buffer.length >= 8) {
          const op = buffer.readInt32LE(0);
          const len = buffer.readInt32LE(4);
          if (buffer.length < 8 + len) break;
          let msg = null;
          try { msg = JSON.parse(buffer.subarray(8, 8 + len).toString()); } catch { /* ignore */ }
          buffer = buffer.subarray(8 + len);
          if (op === 1 && msg?.evt === "READY") {
            this.ready = true;
            this.warned = false;
            this.log(`Discord status connected (${msg.data?.user?.username || "Discord"}).`);
            if (this.enabled) this.send(this.activity);
            done(true);
          } else if (op === 2 || msg?.evt === "ERROR") {
            this.log(`Discord refused the status: ${msg?.data?.message || msg?.message || "unknown error"}`);
          }
        }
      });
      const lost = () => {
        const wasReady = this.ready;
        if (this.socket === socket) { this.socket = null; this.ready = false; }
        done(false);
        if (wasReady) this.retry();
      };
      socket.on("error", lost);
      socket.on("close", lost);
      setTimeout(() => { if (!this.ready && this.socket === socket) socket.destroy(); done(false); }, 4000);
    });
  }

  retry() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.connect(), RETRY_MS);
  }

  stop() {
    clearTimeout(this.timer);
    if (this.socket) { try { this.send(null); this.socket.end(); } catch { /* closing */ } }
    this.socket = null;
    this.ready = false;
  }
}

// ---- Reading the game log to know where the player is -------------------------------------

/** Returns { where, server } for a log line that changes where the player is, else null. */
function readGameLine(line) {
  let m = line.match(/Connecting to ([^,\s]+),\s*(\d+)/);
  if (m) return { where: "server", server: m[1], port: Number(m[2]) };
  if (/Starting integrated minecraft server/i.test(line)) return { where: "singleplayer" };
  if (/Started serving on \d+/i.test(line)) return { where: "lan" };
  if (/Stopping server|Stopping singleplayer server|Disconnected from server|Disconnecting from server/i.test(line)) return { where: "menu" };
  return null;
}

/** Hides private addresses (home network, Tailscale, LAN IPs): only public server names are shown. */
function publicServerName(host) {
  const h = String(host || "").toLowerCase();
  if (!h) return null;
  if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(h)) return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(":")) return null; // raw IPs give away someone's home address
  if (h.endsWith(".ts.net") || h.endsWith(".local")) return null;
  return h;
}

module.exports = { Presence, readGameLine, publicServerName };
