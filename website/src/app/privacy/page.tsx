import type { Metadata } from "next";
import { TAWK_WIDGET, asset } from "@/site";

export const metadata: Metadata = {
  title: "Privacy — Hearth",
  description: "What Hearth keeps, what it sends and to whom. Short version: the Hearth Team collects nothing about you.",
};

const UPDATED = "10 December 2026";

const services = [
  { who: "Microsoft and Xbox Live", why: "Signing in with your Microsoft account, on Microsoft's own sign-in page. Hearth never sees your password." },
  { who: "Mojang", why: "Downloading Minecraft, its files, and the right version of Java to run it." },
  { who: "Fabric, Quilt, Forge and NeoForge", why: "Downloading the mod loader an instance needs." },
  { who: "Modrinth", why: "Searching for mods, shaders, resource packs, datapacks and modpacks, and downloading them. To check for updates, Hearth sends Modrinth fingerprints (hashes) of the mod files in your instances — not the files themselves." },
  { who: "Discord", why: "Showing “Playing Hearth” on your profile, through the Discord app on your own computer. Only when Discord status is switched on in Settings. Home, LAN and private server addresses are never shown." },
  { who: "GitHub", why: "Checking whether a newer Hearth exists, and downloading it when you choose to update." },
];

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-12 font-pixel text-2xl font-bold text-ember-100">{children}</h2>;
}

export default function Privacy() {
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
        <h1 className="font-pixel text-4xl font-bold text-ember-50">Privacy</h1>
        <p className="mt-2 text-sm text-stone-500">Last updated {UPDATED}</p>

        <div className="pixel mt-8 bg-coal p-6">
          <p className="text-ember-100">
            <strong>The short version:</strong> the Hearth Team doesn't collect anything about you. Hearth has no
            accounts of its own, no tracking and no ads, and nothing you do in Hearth is sent to us.
          </p>
        </div>

        <H2>What stays on your computer</H2>
        <p className="mt-4">Everything Hearth keeps is stored only on your own computer:</p>
        <ul className="mt-3 list-disc space-y-1.5 pl-6">
          <li>Your Minecraft sign-in, encrypted with your computer's own secure storage. Offline profiles keep only the name you chose.</li>
          <li>Your instances, mods, worlds, snapshots, settings and play time.</li>
          <li>A log file (hearth.log) that helps fix problems. It never leaves your computer unless you send it to someone yourself.</li>
        </ul>
        <p className="mt-3">Updating Hearth doesn't touch any of this. Uninstalling Hearth leaves it in place, so you can delete it yourself if you want it gone.</p>

        <H2>Who Hearth talks to</H2>
        <p className="mt-4">To do its job, Hearth connects to these services. Each one sees what any website you visit sees, such as your IP address, and handles it under its own privacy policy.</p>
        <div className="mt-5 flex flex-col gap-2">
          {services.map(s => (
            <div key={s.who} className="pixel pixel-sm bg-coal px-5 py-4">
              <div className="font-semibold text-ember-100">{s.who}</div>
              <div className="mt-1 text-sm">{s.why}</div>
            </div>
          ))}
        </div>

        <H2>This website</H2>
        <ul className="mt-4 list-disc space-y-1.5 pl-6">
          <li>The site is hosted by GitHub Pages. GitHub may keep standard server logs, including IP addresses, to keep its service running and secure.</li>
          <li>The download counter asks GitHub how many times Hearth has been downloaded. It counts files, not people, and knows nothing about who downloaded them.</li>
          <li>The “Sparks from the fire” section shows project pictures loaded from Modrinth's servers, which see your IP address like any website would.</li>
          <li>The site sets no cookies of its own and uses no analytics or advertising trackers.</li>
          {TAWK_WIDGET && (
            <li>
              Live chat is provided by tawk.to. If you open the chat, tawk.to stores your messages and whatever you
              choose to tell us, and may set cookies to keep the conversation going. We use chat messages only to answer you.
            </li>
          )}
        </ul>

        <H2>Children</H2>
        <p className="mt-4">Hearth doesn't collect personal information from anyone, of any age. Minecraft accounts for younger players are managed by Microsoft family settings.</p>

        <H2>Changes</H2>
        <p className="mt-4">If Hearth ever starts handling your data differently, this page will change first, with a new date at the top.</p>

        <H2>Questions</H2>
        <p className="mt-4">
          {TAWK_WIDGET
            ? "Ask us anything through the chat on the Hearth website."
            : "Questions about privacy are welcome. Contact the Hearth Team through the Hearth website."}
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
