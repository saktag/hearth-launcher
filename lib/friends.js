// Play with friends: host your own world from your PC, friends join from anywhere.
// No public IP or port forwarding: the free e4mc mod relays the world to an address like
// "brave-fox.sg.e4mc.link" when the host presses "Open to LAN". Friends need no extra mod.

const E4MC = "e4mc"; // Modrinth slug

// e4mc posts this to chat, and Minecraft writes chat to the game log.
const HOSTED = /hosted on domain \[([a-z0-9.-]+\.[a-z]{2,})\]/i;
const CLOSED = /no longer publicly hosted|Stopping server|Stopping singleplayer server/i;

/** { address } when the host's world went public, { closed: true } when it stopped, else null. */
function readHostLine(line) {
  const m = String(line).match(HOSTED);
  if (m) return { address: m[1].toLowerCase() };
  if (CLOSED.test(line)) return { closed: true };
  return null;
}

/** The message the host sends to friends. */
function inviteText({ address, version, loader }) {
  return `Join my Minecraft world! In Hearth press "Join a friend" and paste this message, or in Minecraft use Multiplayer → Direct Connect.\nAddress: ${address}\nMinecraft ${version}${loader ? ` (${loader})` : ""}`;
}

/**
 * Reads an invite message or a bare address. Returns { address, version } or null.
 * Only names and ports are accepted, never anything that could become a command-line flag.
 */
function parseInvite(text) {
  const s = String(text || "").trim();
  let address = s.match(/\b((?:[a-z0-9-]+\.)+e4mc\.link)\b/i)?.[1];
  if (!address) {
    const m = s.match(/Address:\s*([a-z0-9.-]+(?::\d{1,5})?)/i) || s.match(/^([a-z0-9.-]+\.[a-z]{2,}(?::\d{1,5})?)$/i) || s.match(/^(\d{1,3}(?:\.\d{1,3}){3}(?::\d{1,5})?)$/);
    address = m?.[1];
  }
  if (!address || address.startsWith("-") || address.length > 253) return null;
  const version = s.match(/Minecraft\s+(\d[\w.-]*)/i)?.[1] || null;
  return { address: address.toLowerCase(), version };
}

module.exports = { E4MC, readHostLine, inviteText, parseInvite };
