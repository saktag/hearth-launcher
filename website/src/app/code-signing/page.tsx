import type { Metadata } from "next";
import { CODE_URL, DOWNLOADS_REPO, asset } from "@/site";

export const metadata: Metadata = {
  title: "Code signing policy — Hearth",
  description: "How Hearth's installers are built, who approves them, and whether they are signed.",
};

const link = "text-ember-300 underline";

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-12 font-pixel text-2xl font-bold text-ember-100">{children}</h2>;
}

export default function CodeSigning() {
  return (
    <>
      <header className="border-b border-white/5">
        <nav className="mx-auto flex max-w-3xl items-center gap-2.5 px-6 py-3">
          <a href={asset("/")} className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={asset("/logo.png")} alt="" width={32} height={32} style={{ imageRendering: "pixelated" }} />
            <span className="font-pixel text-xl font-bold">Hearth</span>
          </a>
          <a href={asset("/")} className="ml-auto text-sm text-stone-300 hover:text-ember-300">← Back to Hearth</a>
        </nav>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-16 leading-relaxed text-stone-300">
        <h1 className="font-pixel text-4xl font-bold text-ember-50">Code signing policy</h1>
        <p className="mt-2 text-sm text-stone-500">Last updated 27 December 2026</p>

        <H2>Are the installers signed?</H2>
        <p className="mt-4">
          Not yet. We plan to apply to the <a className={link} href="https://signpath.org">SignPath Foundation</a>, which
          signs open source apps for free. This page will change if they accept Hearth.
        </p>

        <H2>How Hearth is built</H2>
        <p className="mt-4">
          All of Hearth&apos;s code is <a className={link} href={CODE_URL}>public on GitHub</a> under the GPL-3 license.
          GitHub&apos;s own computers build each installer from that code and put it on
          the <a className={link} href={`https://github.com/${DOWNLOADS_REPO}/releases`}>release page</a>.
        </p>

        <H2>Who does what</H2>
        <ul className="mt-4 list-disc space-y-1.5 pl-6">
          <li>Writing and reviewing code: <a className={link} href="https://github.com/saktag">saktag</a></li>
          <li>Approving releases: <a className={link} href="https://github.com/saktag">saktag</a></li>
        </ul>

        <H2>Privacy</H2>
        <p className="mt-4">
          The <a className={link} href={asset("/privacy/")}>privacy page</a> lists every service Hearth connects to and why.
        </p>
      </main>

      <footer className="border-t border-white/5">
        <div className="mx-auto max-w-3xl px-6 py-8 text-sm text-stone-500">
          © {new Date().getFullYear()} Hearth Team. Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.
        </div>
      </footer>
    </>
  );
}
