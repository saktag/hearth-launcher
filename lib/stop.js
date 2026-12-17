// Closes a running Minecraft: politely first, so it can save the world, then by force if it is stuck.
const { spawn } = require("child_process");

function taskkill(args) {
  // Without /F this asks the window to close, like pressing its X. (child.kill() on Windows never asks.)
  spawn("taskkill", args, { windowsHide: true, stdio: "ignore" }).on("error", () => {});
}

/** Resolves to "closed" when the game ended by itself, "forced" when it had to be killed. */
function stopGame(child, { waitMs = 10000 } = {}) {
  return new Promise(resolve => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve("closed");
    const pid = String(child.pid);
    let forced = false;
    const timer = setTimeout(() => {
      forced = true;
      if (process.platform === "win32") taskkill(["/PID", pid, "/T", "/F"]);
      else child.kill("SIGKILL");
    }, waitMs);
    child.once("exit", () => { clearTimeout(timer); resolve(forced ? "forced" : "closed"); });
    if (process.platform === "win32") taskkill(["/PID", pid]);
    else child.kill("SIGTERM");
  });
}

module.exports = { stopGame };
