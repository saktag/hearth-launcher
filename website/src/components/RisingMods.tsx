// Mods, shaders, resource packs and datapacks drifting up out of the fire like sparks.
// The list is fetched from Modrinth when the site is built, so every rebuild brings a fresh mix.

type Hit = { slug: string; title: string; description: string; icon_url: string | null; downloads: number; project_type: string };
type Spark = { slug: string; title: string; description: string; icon: string | null; downloads: number; kind: string; href: string };

const GROUPS = [
  { kind: "Mod", facets: [["project_type:mod"], ["categories:fabric", "categories:neoforge", "categories:forge"]], count: 16, path: "mod" },
  { kind: "Shader", facets: [["project_type:shader"]], count: 6, path: "shader" },
  { kind: "Resource pack", facets: [["project_type:resourcepack"]], count: 6, path: "resourcepack" },
  { kind: "Datapack", facets: [["categories:datapack"]], count: 6, path: "datapack" },
];

async function fetchGroup(g: (typeof GROUPS)[number]): Promise<Spark[]> {
  // A random slice of the 60 most-followed, so the mix changes between builds.
  const offset = Math.floor(Math.random() * (60 - g.count));
  const url = new URL("https://api.modrinth.com/v2/search");
  url.searchParams.set("facets", JSON.stringify(g.facets));
  url.searchParams.set("index", "follows");
  url.searchParams.set("limit", String(g.count));
  url.searchParams.set("offset", String(offset));
  try {
    const res = await fetch(url, { headers: { "User-Agent": "hearth-website (static build)" } });
    if (!res.ok) return [];
    const data = (await res.json()) as { hits: Hit[] };
    return data.hits.map(h => ({
      slug: h.slug, title: h.title, description: h.description, icon: h.icon_url, downloads: h.downloads, kind: g.kind,
      href: `https://modrinth.com/${g.path}/${h.slug}`,
    }));
  } catch {
    return [];
  }
}

const short = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n);

const KIND_COLOR: Record<string, string> = {
  Mod: "text-ember-300",
  Shader: "text-amber-200",
  "Resource pack": "text-rose-300",
  Datapack: "text-lime-300",
};

function Card({ s }: { s: Spark }) {
  return (
    <a href={s.href} target="_blank" rel="noopener" className="spark-card pixel pixel-sm flex gap-3 bg-coal/95 p-3 transition-colors hover:bg-ash">
      {s.icon ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={s.icon} alt="" width={44} height={44} loading="lazy" className="h-11 w-11 shrink-0 object-cover" style={{ imageRendering: "pixelated" }} />
      ) : (
        <span className="h-11 w-11 shrink-0 bg-ash" />
      )}
      <span className="min-w-0">
        <span className="block truncate font-semibold text-ember-50">{s.title}</span>
        <span className="line-clamp-2 text-xs leading-snug text-stone-400">{s.description}</span>
        <span className="mt-1 block text-[11px] text-stone-500">
          <span className={KIND_COLOR[s.kind]}>{s.kind}</span> · {short(s.downloads)} downloads
        </span>
      </span>
    </a>
  );
}

export async function RisingMods() {
  const groups = await Promise.all(GROUPS.map(fetchGroup));
  // Weave the kinds together so each column has a mix.
  const all: Spark[] = [];
  for (let i = 0; all.length < groups.flat().length; i++) for (const g of groups) if (g[i]) all.push(g[i]);
  if (all.length < 8) return null; // Modrinth unreachable at build time: leave the section out

  const columns = 4;
  const cols = Array.from({ length: columns }, (_, c) => all.filter((_, i) => i % columns === c));
  const speeds = [46, 58, 40, 52]; // seconds per loop, so columns drift at different paces

  return (
    <div className="rising relative h-[560px] overflow-hidden">
      <div className="grid h-full grid-cols-2 gap-4 lg:grid-cols-4">
        {cols.map((col, c) => (
          <div key={c} className={`rise-track ${c >= 2 ? "hidden lg:flex" : "flex"}`} style={{ animationDuration: `${speeds[c]}s`, animationDelay: `-${c * 9}s` }}>
            {/* Two copies, so the loop is seamless. */}
            {[0, 1].map(copy => (
              <div key={copy} className="flex flex-col gap-4 pb-4" aria-hidden={copy === 1}>
                {col.map(s => <Card key={`${copy}-${s.slug}`} s={s} />)}
              </div>
            ))}
          </div>
        ))}
      </div>
      {/* The fire the cards rise out of. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-[radial-gradient(ellipse_at_50%_100%,#f97a1a66,#b9440f22_45%,transparent_70%)]" />
    </div>
  );
}
