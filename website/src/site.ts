/** The public "owner/repo" that holds only the finished installers and the built website. Set by the deploy workflow. */
export const DOWNLOADS_REPO = process.env.NEXT_PUBLIC_DOWNLOADS_REPO || "saktag/hearth";
/** The public code of Hearth and this website. */
export const CODE_URL = "https://github.com/saktag/hearth-launcher";
export const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";

const latest = (file: string) => `https://github.com/${DOWNLOADS_REPO}/releases/latest/download/${file}`;

export const downloads = {
  windows: { label: "Windows", file: "Hearth-Windows-Setup.exe", url: latest("Hearth-Windows-Setup.exe"), note: "Windows 10 and 11 · 64-bit" },
  macArm: { label: "macOS · Apple chip", file: "Hearth-Mac-arm64.dmg", url: latest("Hearth-Mac-arm64.dmg"), note: "M1, M2, M3, M4 and newer" },
  macIntel: { label: "macOS · Intel", file: "Hearth-Mac-x64.dmg", url: latest("Hearth-Mac-x64.dmg"), note: "Older Intel Macs" },
  linuxAppImage: { label: "Linux · AppImage", file: "Hearth-Linux.AppImage", url: latest("Hearth-Linux.AppImage"), note: "Runs on almost any distro" },
  linuxDeb: { label: "Linux · .deb", file: "Hearth-Linux.deb", url: latest("Hearth-Linux.deb"), note: "Ubuntu, Debian, Mint, Pop!_OS" },
};
export type DownloadKey = keyof typeof downloads;

export const asset = (p: string) => `${BASE}${p}`;

/**
 * Live chat (tawk.to, free). Paste the two parts of your widget link here:
 * from https://embed.tawk.to/AAAA/BBBB  →  "AAAA/BBBB". Empty = no chat on the site.
 */
export const TAWK_WIDGET = process.env.NEXT_PUBLIC_TAWK_WIDGET || "6b19f165f0ea2143cbfb6ac2/1k9eldtdc";
