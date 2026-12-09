import fs from "node:fs";
import path from "node:path";

/** Read the launcher's version from its own package.json, so the site never goes stale. */
export function launcherVersion(): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "..", "package.json"), "utf8"));
    return pkg.version;
  } catch {
    return "";
  }
}
