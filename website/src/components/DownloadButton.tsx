"use client";

import { useEffect, useState } from "react";
import { downloads, type DownloadKey } from "@/site";
import { DownloadCount } from "@/components/DownloadCount";

type Guess = { key: DownloadKey; name: string } | null;

/** Best guess at the visitor's system. Can't tell Apple-chip Macs from Intel ones, so Macs get both. */
function guess(): Guess {
  const ua = navigator.userAgent;
  if (/Windows/i.test(ua)) return { key: "windows", name: "Windows" };
  if (/Mac OS X|Macintosh/i.test(ua) && !/iPhone|iPad/i.test(ua)) return { key: "macArm", name: "macOS" };
  if (/Linux|X11/i.test(ua) && !/Android/i.test(ua)) return { key: "linuxAppImage", name: "Linux" };
  return null; // phones and tablets: Hearth is a desktop app
}

export function DownloadButton({ version }: { version: string }) {
  const [os, setOs] = useState<Guess>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { setOs(guess()); setReady(true); }, []);

  const d = os ? downloads[os.key] : null;
  return (
    <div className="flex flex-col items-center gap-3 sm:items-start">
      <a
        href={d ? d.url : "#download"}
        className="btn-fire pixel inline-flex items-center gap-3 px-8 py-4 text-lg font-bold"
      >
        <svg width="20" height="20" viewBox="0 0 16 16" aria-hidden="true" shapeRendering="crispEdges">
          <path fill="currentColor" d="M7 1h2v8h2V7h2v2h-1v1h-1v1h-1v1H9v1H7v-1H6v-1H5v-1H4V9H3V7h2v2h2zM2 14h12v1H2z" />
        </svg>
        {d && os ? `Download for ${os.name}` : "Download Hearth"}
      </a>
      <p className="text-sm text-stone-400">
        {version && <>Version {version} · </>}Free<DownloadCount className="before:content-['_·_']" />
        {os?.key === "macArm" && (
          <> · Older Intel Mac? <a className="text-ember-300 underline-offset-4 hover:underline" href={downloads.macIntel.url}>Get the Intel version</a></>
        )}
        {ready && !os && <> · Hearth runs on Windows, macOS and Linux computers</>}
        {" · "}<a className="text-ember-300 underline-offset-4 hover:underline" href="#download">Other systems</a>
      </p>
    </div>
  );
}
