import fs from "node:fs";
import path from "node:path";
import { DOWNLOADS_REPO } from "@/site";

/**
 * The version people can download right now: the latest release on GitHub, asked once when the site is built.
 * package.json is only the fallback, because it can be ahead of the last release.
 */
export async function launcherVersion(): Promise<string> {
  try {
    const res = await fetch(`https://api.github.com/repos/${DOWNLOADS_REPO}/releases/latest`);
    const tag: unknown = res.ok ? (await res.json()).tag_name : null;
    if (typeof tag === "string") return tag.replace(/^v/, "");
  } catch { /* offline build: use package.json */ }
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "..", "package.json"), "utf8"));
    return pkg.version;
  } catch {
    return "";
  }
}
