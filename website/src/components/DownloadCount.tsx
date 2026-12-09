"use client";

import { useEffect, useState } from "react";
import { DOWNLOADS_REPO } from "@/site";

let cached: Promise<number | null> | null = null;

/** Adds up GitHub's download counter for every file of every Hearth release. */
function fetchTotal(): Promise<number | null> {
  cached ??= fetch(`https://api.github.com/repos/${DOWNLOADS_REPO}/releases?per_page=100`)
    .then(r => (r.ok ? r.json() : null))
    .then((releases: { assets: { download_count: number }[] }[] | null) =>
      releases ? releases.reduce((sum, r) => sum + r.assets.reduce((s, a) => s + a.download_count, 0), 0) : null)
    .catch(() => null);
  return cached;
}

/** "1,234 downloads". Shows nothing until there's at least one download (or if GitHub can't be reached). */
export function DownloadCount({ className = "" }: { className?: string }) {
  const [total, setTotal] = useState<number | null>(null);
  useEffect(() => { fetchTotal().then(setTotal); }, []);
  if (!total) return null;
  return (
    <span className={className}>
      <span className="font-semibold text-ember-300">{total.toLocaleString("en-US")}</span> download{total === 1 ? "" : "s"}
    </span>
  );
}
