import { DownloadButton } from "@/components/DownloadButton";
import { ChatButton, LiveChat } from "@/components/LiveChat";
import { DownloadCount } from "@/components/DownloadCount";
import { RisingMods } from "@/components/RisingMods";
import { asset, downloads } from "@/site";
import { launcherVersion } from "@/version";

const features = [
  { icon: "M3 3h4v4H3zM9 3h4v4H9zM3 9h4v4H3zM9 9h4v4H9z", title: "The loader picks itself", text: "Add a mod and Hearth sets up Fabric, Forge, NeoForge or Quilt to match. You never install a loader by hand." },
  { icon: "M7 2h2v7h2V7h2v2h-1v1h-1v1h-1v1H7v-1H6v-1H5V9H4V7h2v2h1zM3 13h10v2H3z", title: "Every update in one click", text: "Outdated mods get a badge. Press Update all, or run a Tune-up to also catch missing parts and clashing mods." },
  { icon: "M4 2h8v1h1v11H3V3h1zM5 5v2h6V5zM5 9v2h4V9z", title: "Snapshots before changes", text: "Hearth saves your mods and settings before every update. Something broke? Roll back. Worlds are never touched." },
  { icon: "M7 1h2v2H7zM3 3h2v2H3zM11 3h2v2h-2zM5 5h6v6H5zM1 7h2v2H1zM13 7h2v2h-2zM3 11h2v2H3zM11 11h2v2h-2zM7 13h2v2H7z", title: "Shaders without setup", text: "Pick a shader and Hearth adds Iris and Sodium for you. Choose which instance gets it, switch it on, done." },
  { icon: "M2 4h12v9H2zM4 6v2h3V6zM9 6v2h3V6zM4 10v1h8v-1z", title: "Datapacks into any world", text: "Browse datapacks and drop them straight into the world you choose, or into every new world you make." },
  { icon: "M1 4h6v8H1zM9 4h6v8H9zM3 6v4h2V6zM11 6v4h2V6z", title: "Java and Bedrock together", text: "One launcher for both editions. Back up Bedrock worlds, import .mcworld files and install add-ons." },
  { icon: "M2 3h12v8H9l-3 3v-3H2zM5 6v2h2V6zM9 6v2h2V6z", title: "Shows up on Discord", text: "Friends see “Playing Hearth” with your instance and server. Home and LAN addresses always stay private." },
  { icon: "M3 2h7l3 3v9H3zM6 7v5h4V7zM5 4v1h3V4z", title: "Share whole modpacks", text: "Export an instance as a .mrpack and a friend can import it in one go — same mods, same versions." },
];

const faq = [
  { q: "Is Hearth free?", a: "Yes, completely. No ads, no account needed to download." },
  { q: "Do I need to own Minecraft?", a: "Yes. Sign in with the Microsoft account that owns Minecraft — Hearth uses Microsoft's own sign-in page and never sees your password. Your sign-in is stored encrypted on your computer." },
  { q: "Windows says “Windows protected your PC”.", a: "That warning appears for new apps that haven't paid for a code-signing certificate yet. Click More info, then Run anyway." },
  { q: "macOS says Hearth can't be opened.", a: "Open System Settings → Privacy & Security, scroll down and click Open Anyway next to Hearth. You only need to do this once. If it says Hearth is “damaged”, open Terminal and run: xattr -cr /Applications/Hearth.app" },
  { q: "How do I run the Linux AppImage?", a: "Right-click it → Properties → Permissions → Allow executing as a program, then double-click it. If it won't start, install libfuse2 (sudo apt install libfuse2), or use the .deb instead." },
  { q: "Can I play Bedrock on a Mac?", a: "Bedrock Edition isn't made for macOS, so on a Mac Hearth runs Java Edition only. Bedrock works on Windows, and on Linux through the community mcpelauncher." },
  { q: "Where do the mods come from?", a: "Mods, shaders, resource packs and datapacks are found through Modrinth's public catalogue and downloaded straight from Modrinth." },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 16 16" width="28" height="28" aria-hidden="true" shapeRendering="crispEdges" className="text-ember-400">
      <path fill="currentColor" fillRule="evenodd" d={d} />
    </svg>
  );
}

function Shot({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  return (
    <div className={`pixel glow overflow-hidden bg-coal ${className}`}>
      <div className="flex gap-1.5 bg-ash px-3 py-2" aria-hidden="true">
        <i className="h-2.5 w-2.5 bg-ember-500" /><i className="h-2.5 w-2.5 bg-stone-600" /><i className="h-2.5 w-2.5 bg-stone-600" />
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={asset(src)} alt={alt} width={1280} height={820} className="block h-auto w-full" />
    </div>
  );
}

function Clip({ src, label, className = "", poster }: { src: string; label: string; className?: string; poster?: string }) {
  return (
    <div className={`pixel glow overflow-hidden bg-coal ${className}`}>
      <div className="flex gap-1.5 bg-ash px-3 py-2" aria-hidden="true">
        <i className="h-2.5 w-2.5 bg-ember-500" /><i className="h-2.5 w-2.5 bg-stone-600" /><i className="h-2.5 w-2.5 bg-stone-600" />
      </div>
      <video className="block h-auto w-full" src={asset(src)} poster={poster ? asset(poster) : undefined} autoPlay muted loop playsInline preload="metadata" aria-label={label} />
    </div>
  );
}

const fresh = [
  { clip: "/media/jump.mp4", title: "Jump back in", text: "Your recent worlds and servers wait on Home. One click and Minecraft opens straight into them — no menus." },
  { clip: "/media/friends.mp4", title: "Play with friends", text: "Host your world and send the invite Hearth copies for you. Friends join from anywhere: no server to rent, no IP address." },
  { clip: "/media/boost.mp4", title: "Boost FPS", text: "On an older PC? Hearth spots it and adds free FPS mods like Sodium, with lighter settings. A snapshot is saved first." },
  { clip: "/media/mods.mp4", title: "Popular mods, ready", text: "A fresh instance shows the most popular mods for its Minecraft version, each one a click away." },
];

function DownloadCard({ title, items, note }: { title: string; items: (keyof typeof downloads)[]; note: string }) {
  return (
    <div className="pixel flex flex-col gap-4 bg-coal p-6">
      <h3 className="font-pixel text-2xl text-ember-100">{title}</h3>
      <div className="flex flex-col gap-2">
        {items.map((k, i) => (
          <a key={k} href={downloads[k].url} className={`pixel pixel-sm block px-4 py-3 ${i === 0 ? "btn-fire font-semibold" : "bg-ash text-stone-200 transition-colors hover:bg-stone-700"}`}>
            <span className="block">{downloads[k].label}</span>
            <span className={`block text-xs ${i === 0 ? "text-ember-950/80" : "text-stone-400"}`}>{downloads[k].note}</span>
          </a>
        ))}
      </div>
      <p className="text-sm text-stone-400">{note}</p>
    </div>
  );
}

export default async function Home() {
  const version = launcherVersion();
  const embers = Array.from({ length: 18 }, (_, i) => ({
    left: `${(i * 53) % 100}%`, delay: `${(i * 0.7) % 6}s`, dur: `${6 + ((i * 1.3) % 5)}s`, drift: `${((i * 37) % 80) - 40}px`,
  }));

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-white/5 bg-ink/85 backdrop-blur">
        <nav className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-3">
          <a href="#" className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={asset("/logo.png")} alt="" width={32} height={32} style={{ imageRendering: "pixelated" }} />
            <span className="font-pixel text-xl font-bold">Hearth</span>
          </a>
          <div className="ml-auto flex items-center gap-5 text-sm text-stone-300">
            <a className="hidden hover:text-ember-300 sm:inline" href="#new">What&apos;s new</a>
            <a className="hidden hover:text-ember-300 sm:inline" href="#features">Features</a>
            <a className="hidden hover:text-ember-300 sm:inline" href="#faq">Help</a>
            <a className="hidden hover:text-ember-300 sm:inline" href="#team">Team</a>
            <a className="btn-fire pixel pixel-sm px-4 py-1.5 font-semibold" href="#download">Download</a>
          </div>
        </nav>
      </header>

      <main>
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_100%,#f97a1a33,transparent_60%)]" />
          <div className="embers" aria-hidden="true">
            {embers.map((e, i) => (
              <i key={i} style={{ left: e.left, animationDelay: e.delay, animationDuration: e.dur, ["--drift" as string]: e.drift }} />
            ))}
          </div>
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-6 pb-20 pt-16 lg:grid-cols-[1fr_1.15fr] lg:pt-24">
            <div className="text-center sm:text-left">
              <a href="#new" className="pixel pixel-sm mb-5 inline-flex items-center gap-2 bg-ash px-3 py-1.5 text-sm text-ember-200 transition-colors hover:bg-stone-700">
                <span className="bg-ember-500 px-1.5 font-pixel text-xs text-ink">NEW</span> Hearth 2.7 is here — see what&apos;s new
              </a>
              <p className="mb-4 font-pixel text-sm uppercase tracking-[0.2em] text-ember-400">Minecraft launcher</p>
              <h1 className="font-pixel text-5xl font-bold leading-[1.05] text-ember-50 sm:text-6xl">
                Pull up a seat.<br /><span className="text-ember-400">We&apos;ll handle the mods.</span>
              </h1>
              <p className="mt-6 max-w-xl text-lg text-stone-300">
                Hearth picks the mod loader for you, gets you back into your worlds in one click, and makes older PCs run
                smoother. Java and Bedrock, in one warm little launcher.
              </p>
              <div className="mt-8"><DownloadButton version={version} /></div>
            </div>
            <Clip src="/media/hero-home.mp4" poster="/shots/home-2.7.webp" label="Hearth 2.7's Home: a pixel campfire under the stars, recent worlds and your instances" />
          </div>
        </section>

        <section id="new" className="scroll-mt-20 border-y border-white/5 bg-[radial-gradient(ellipse_at_50%_0%,#f97a1a22,transparent_55%),linear-gradient(180deg,#110d0b,#16110f)]">
          <div className="mx-auto max-w-6xl px-6 py-20">
            <p className="font-pixel text-sm uppercase tracking-[0.2em] text-ember-400">New in 2.7</p>
            <h2 className="mt-2 font-pixel text-4xl font-bold text-ember-50 sm:text-5xl">We lit a fire under it</h2>
            <p className="mt-3 max-w-2xl text-stone-400">
              A warmer Home with a living campfire, one-click ways back into your game, and help for older PCs.
              Already have Hearth? It updates itself — just open it.
            </p>
            <div className="pixel glow mt-10 overflow-hidden bg-coal">
              <video className="block h-auto w-full" src={asset("/media/trailer-2.7.mp4")} poster={asset("/media/trailer-poster.jpg")} controls playsInline preload="none" aria-label="Hearth 2.7 trailer, 40 seconds" />
            </div>
            <div className="mt-12 grid gap-6 md:grid-cols-2">
              {fresh.map(f => (
                <div key={f.title} className="pixel flex flex-col bg-coal">
                  <video className="block aspect-[16/10] w-full bg-ink object-cover" src={asset(f.clip)} autoPlay muted loop playsInline preload="metadata" aria-label={`${f.title} in Hearth`} />
                  <div className="p-6">
                    <h3 className="font-pixel text-2xl text-ember-100">{f.title}</h3>
                    <p className="mt-2 text-stone-400">{f.text}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-6 grid items-center gap-8 lg:grid-cols-[1.4fr_1fr]">
              <Clip src="/media/instances.mp4" label="Instances shown as stone panels with their own Play buttons" />
              <div>
                <h3 className="font-pixel text-2xl text-ember-100">A fresh, warmer look</h3>
                <p className="mt-2 text-stone-400">Pixel icons, stone panels, and instance cards with a real Play button. Edit and Delete stay out of the way until you need them.</p>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-20">
          <h2 className="font-pixel text-4xl font-bold text-ember-50">Less fiddling, more playing</h2>
          <p className="mt-3 max-w-2xl text-stone-400">Everything that usually needs a guide, a forum thread and three tries — Hearth does in the background.</p>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map(f => (
              <div key={f.title} className="pixel bg-coal p-6 transition-colors hover:bg-ash">
                <Icon d={f.icon} />
                <h3 className="mt-4 font-semibold text-ember-100">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-stone-400">{f.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-16">
          <div className="text-center">
            <h2 className="font-pixel text-4xl font-bold text-ember-50">Sparks from the fire</h2>
            <p className="mx-auto mt-3 max-w-2xl text-stone-400">
              A handful of the thousands of mods, shaders, resource packs and datapacks you can add from inside Hearth —
              each one a click away, with the right loader picked for you.
            </p>
          </div>
          <div className="mt-10"><RisingMods /></div>
          <p className="mt-4 text-center text-xs text-stone-500">Found through Modrinth. Point at a column to pause it.</p>
        </section>

        <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-16 lg:grid-cols-2">
          <Shot src="/shots/packs.webp" alt="Hearth's shaders page with shader packs ready to add" />
          <div>
            <h2 className="font-pixel text-3xl font-bold text-ember-50">Find it. Add it. Play.</h2>
            <p className="mt-4 text-stone-300">
              Search thousands of mods, shaders, resource packs and datapacks without leaving the launcher. Each one shows
              how heavy it is on your PC, and you choose exactly which instance — or which world — it goes into.
            </p>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-16 lg:grid-cols-2">
          <div className="lg:order-2"><Shot src="/shots/home-2.7.webp" alt="Hearth's Home: the selected instance under a pixel night sky, recent worlds and your instances" /></div>
          <div>
            <h2 className="font-pixel text-3xl font-bold text-ember-50">Your instances, around the fire</h2>
            <p className="mt-4 text-stone-300">
              Every instance keeps its own mods, worlds and settings, plus how long you've played it. Up to five accounts,
              switch between them in a click.
            </p>
          </div>
        </section>

        <section id="download" className="scroll-mt-20 border-y border-white/5 bg-[linear-gradient(180deg,#1c1714,#110d0b)]">
          <div className="mx-auto max-w-6xl px-6 py-20">
            <h2 className="font-pixel text-4xl font-bold text-ember-50">Download Hearth</h2>
            <p className="mt-3 text-stone-400">{version ? `Version ${version} · ` : ""}Free for Windows, macOS and Linux.<DownloadCount className="before:content-['_·_']" /></p>
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              <DownloadCard title="Windows" items={["windows"]} note="Double-click to install. Hearth opens by itself when it's done." />
              <DownloadCard title="macOS" items={["macArm", "macIntel"]} note="Open the .dmg and drag Hearth into Applications. Not sure which Mac you have?  → About This Mac." />
              <DownloadCard title="Linux" items={["linuxAppImage", "linuxDeb"]} note="AppImage runs anywhere. The .deb adds Hearth to your apps menu." />
            </div>
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-6 py-20">
          <h2 className="font-pixel text-4xl font-bold text-ember-50">Questions</h2>
          <div className="mt-8 flex flex-col gap-2">
            {faq.map(f => (
              <details key={f.q} className="pixel group bg-coal open:bg-ash">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-semibold text-ember-100">
                  {f.q}
                  <span className="font-pixel text-ember-400 transition-transform group-open:rotate-45" aria-hidden="true">+</span>
                </summary>
                <p className="px-5 pb-5 text-stone-300">{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <section id="team" className="scroll-mt-20 border-t border-white/5">
        <div className="mx-auto flex max-w-3xl flex-col items-center px-6 py-20 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={asset("/logo.png")} alt="" width={72} height={72} style={{ imageRendering: "pixelated" }} />
          <h2 className="mt-6 font-pixel text-4xl font-bold text-ember-50">Made by the Hearth Team</h2>
          <p className="mt-4 max-w-xl text-stone-300">
            A small group of players building the launcher we always wanted: one that sets things up for you, keeps
            your mods fresh, and never loses your stuff. Every feature starts with someone asking “why is this so hard?”
          </p>
          <p className="mt-3 text-stone-400">Found a bug or have an idea? We read every message.</p>
          <ChatButton className="btn-fire pixel mt-8 px-6 py-3 font-semibold">Chat with us</ChatButton>
        </div>
      </section>

      <footer className="border-t border-white/5">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-6 py-8 text-sm text-stone-500 sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} Hearth Team. All rights reserved. · Mod search by Modrinth · <a className="text-stone-400 hover:text-ember-300" href={asset("/privacy/")}>Privacy</a></p>
          <p>Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.</p>
        </div>
      </footer>
      <LiveChat />
    </>
  );
}
