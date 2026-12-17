const test = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { stopGame } = require("../lib/stop");

const start = async code => {
  const child = spawn(process.execPath, ["-e", `${code}; console.log("ready"); setInterval(() => {}, 1000)`]);
  await once(child.stdout, "data");
  return child;
};

test("a game that closes itself gets to finish saving", { skip: process.platform === "win32" }, async () => {
  const child = await start(`process.on("SIGTERM", () => setTimeout(() => process.exit(7), 300))`);
  const closed = once(child, "exit");
  assert.equal(await stopGame(child, { waitMs: 5000 }), "closed");
  assert.deepEqual(await closed, [7, null]);
});

test("a stuck game is forced closed after the wait", { skip: process.platform === "win32" }, async () => {
  const child = await start(`process.on("SIGTERM", () => {})`);
  const closed = once(child, "exit");
  const t = Date.now();
  assert.equal(await stopGame(child, { waitMs: 400 }), "forced");
  assert.ok(Date.now() - t >= 390);
  assert.deepEqual(await closed, [null, "SIGKILL"]);
});

test("a game that already closed is left alone", async () => {
  const child = spawn(process.execPath, ["-e", ""]);
  await once(child, "exit");
  assert.equal(await stopGame(child, { waitMs: 100 }), "closed");
});
