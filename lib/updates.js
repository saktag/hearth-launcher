// Checks the public Hearth release page for a newer version, and on Windows and the Linux
// AppImage downloads and installs it in one click. Elsewhere it opens the download instead.
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { Readable } = require("stream");

const REPO = require("../package.json").hearth?.updatesRepo || "saktag/hearth";
const UA = { "User-Agent": "hearth-launcher", Accept: "application/vnd.github+json" };

/** "2.10.0" > "2.9.3"; ignores a leading "v". */
function newer(a, b) {
  const pa = String(a).replace(/^v/, "").split(/[.-]/).map(n => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, "").split(/[.-]/).map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}

/** Which release file fits this computer, and whether Hearth can install it by itself. */
function pickAsset(assets, packaged) {
  const byName = name => assets.find(a => a.name === name);
  if (process.platform === "win32") return { asset: byName("Hearth-Windows-Setup.exe"), auto: packaged };
  if (process.platform === "darwin") return { asset: byName(process.arch === "arm64" ? "Hearth-Mac-arm64.dmg" : "Hearth-Mac-x64.dmg"), auto: false };
  if (process.env.APPIMAGE) return { asset: byName("Hearth-Linux.AppImage"), auto: packaged };
  return { asset: byName("Hearth-Linux.deb"), auto: false }; // .deb needs the system installer
}

class Updates {
  constructor({ currentVersion, packaged, log = () => {} }) {
    this.current = currentVersion;
    this.packaged = packaged;
    this.log = log;
    this.latest = null;
    this.busy = false;
  }

  async check() {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: UA });
    if (res.status === 404) return { available: false }; // no releases yet
    if (!res.ok) throw new Error(`Update check failed (${res.status})`);
    const release = await res.json();
    const version = String(release.tag_name).replace(/^v/, "");
    if (!newer(version, this.current)) return { available: false, version };
    const { asset, auto } = pickAsset(release.assets || [], this.packaged);
    this.latest = { version, asset };
    return {
      available: true,
      version,
      current: this.current,
      canInstall: Boolean(asset && auto),
      downloadUrl: asset?.browser_download_url || release.html_url
    };
  }

  /** Downloads the new version and starts it. Resolves just before Hearth should quit. */
  async install(onProgress = () => {}) {
    const asset = this.latest?.asset;
    if (!asset) throw new Error("No update to install.");
    if (this.busy) throw new Error("Already updating.");
    this.busy = true;
    try {
      const target = process.platform === "win32"
        ? path.join(os.tmpdir(), `Hearth-Setup-${this.latest.version}.exe`)
        : `${process.env.APPIMAGE}.new`;
      await this.download(asset, target, onProgress);

      if (process.platform === "win32") {
        // Silent install over the current copy, then open Hearth again.
        spawn(target, ["/S", "--force-run"], { detached: true, stdio: "ignore" }).unref();
      } else {
        fs.chmodSync(target, 0o755);
        fs.renameSync(target, process.env.APPIMAGE); // safe on Linux while the old one is running
        spawn(process.env.APPIMAGE, [], { detached: true, stdio: "ignore" }).unref();
      }
      this.log(`Installing Hearth ${this.latest.version}…`);
    } finally {
      this.busy = false;
    }
  }

  async download(asset, target, onProgress) {
    const res = await fetch(asset.browser_download_url, { headers: { "User-Agent": UA["User-Agent"] } });
    if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`);
    const total = asset.size || Number(res.headers.get("content-length")) || 0;
    const hash = crypto.createHash("sha256");
    let done = 0;
    let lastPct = -1;
    const out = fs.createWriteStream(target);
    try {
      for await (const chunk of Readable.fromWeb(res.body)) {
        hash.update(chunk);
        done += chunk.length;
        if (!out.write(chunk)) await new Promise(r => out.once("drain", r));
        const pct = total ? Math.floor((done / total) * 100) : 0;
        if (pct !== lastPct) { lastPct = pct; onProgress(pct); }
      }
      await new Promise((resolve, reject) => out.end(err => (err ? reject(err) : resolve())));
    } catch (e) {
      out.destroy();
      fs.rmSync(target, { force: true });
      throw e;
    }
    // Make sure the file arrived whole and unchanged before running it.
    const expected = String(asset.digest || "").replace(/^sha256:/, "");
    if ((total && done !== total) || (expected && expected !== hash.digest("hex"))) {
      fs.rmSync(target, { force: true });
      throw new Error("The download was damaged. Please try again.");
    }
  }
}

module.exports = { Updates, newer };
