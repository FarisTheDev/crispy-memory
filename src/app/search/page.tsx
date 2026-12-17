import type { Metadata } from "next";
import Link from "next/link";
import { Search as SearchIcon } from "lucide-react";
import { Poster } from "@/components/PosterCard";
import { searchAnime, type Anime } from "@/lib/tmdb";
import { searchToonSmart, type ToonSearchItem } from "@/lib/toonStreamApi";
import { CATALOGUE } from "@/lib/catalogue";

export const metadata: Metadata = { title: "Search" };
export const dynamic = "force-dynamic";

type Params = { q?: string };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const { q = "" } = await searchParams;
  const query = q.trim();

  let anime: Anime[] = [];
  let streams: ToonSearchItem[] = [];
  let streamNote: string | null = null;

  if (query) {
    try {
      anime = await searchAnime(query);
    } catch {
      anime = [];
    }
    try {
      /* The ToonStream scraper API is the single stream index now — it
         returns absolute provider links straight from its /search route. */
      const res = await searchToonSmart(query);
      if (res.ok) streams = res.data.results ?? [];
      else streamNote = res.message;
    } catch {
      streamNote = "Stream API unreachable";
    }
  }

  const local = query
    ? CATALOGUE.filter((a) => a.title.toLowerCase().includes(query.toLowerCase()))
    : [];
  const merged = [...anime];
  for (const l of local) if (!merged.some((m) => m.id === l.id)) merged.push(l);

  return (
    <div className="min-h-screen px-5 py-8 sm:px-8">
      
      <h1 className="display text-[clamp(2.6rem,6vw,4rem)] text-bright">Search</h1>

      <form action="/search" method="get" className="mt-5 max-w-[640px]">
        <div className="flex items-center gap-3 border border-line bg-panel px-4 focus-within:border-signal">
          <SearchIcon size={16} className="text-dimmer" />
          <input
            name="q"
            defaultValue={query}
            placeholder="Naruto, Chainsaw Man, Dandadan…"
            className="w-full bg-transparent py-3.5 text-[15px] text-bright outline-none placeholder:text-dimmer"
          />
          <button
            type="submit"
            className="shrink-0 bg-signal px-3 py-2 font-mono text-[10.5px] uppercase tracking-[0.16em] text-chassis"
          >
            Scan
          </button>
        </div>
      </form>

      {!query && (
        <div className="mt-10 border-t border-line pt-6">
          <span className="text-[13px] text-dimmer">Popular searches</span>
          <div className="mt-4 flex flex-wrap gap-2">
            {["Naruto", "Jujutsu Kaisen", "Demon Slayer", "Chainsaw Man", "Spy x Family", "Dandadan"].map(
              (t) => (
                <Link
                  key={t}
                  href={`/search?q=${encodeURIComponent(t)}`}
                  className="border border-line px-3.5 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.14em] text-dim transition-colors hover:border-signal hover:text-signal"
                >
                  {t}
                </Link>
              ),
            )}
          </div>
        </div>
      )}

      {query && (
        <>
          <div className="mt-9 border-t border-line pt-5">
            <header className="mb-4 flex items-baseline gap-3">
              <span className="font-mono text-[11px] tabular text-signal">01</span>
              <div>
                <span className="micro block">Titles</span>
                <h2 className="display mt-1.5 text-[26px] text-bright">
                  {merged.length} titles for “{query}”
                </h2>
              </div>
            </header>
            {merged.length ? (
              <div className="flex flex-wrap gap-x-3 gap-y-6">
                {merged.map((a, i) => (
                  <Poster key={`${a.id}-${i}`} anime={a} index={i} />
                ))}
              </div>
            ) : (
              <p className="border border-dashed border-line px-4 py-6 text-[13.5px] text-dimmer">
                Nothing matched that. Try a shorter title.
              </p>
            )}
          </div>

          <div className="mt-10 border-t border-line pt-5">
            <header className="mb-4 flex items-baseline gap-3">
              <span className="font-mono text-[11px] tabular text-signal">02</span>
              <div>
                <span className="micro block">Available to stream</span>
                <h2 className="display mt-1.5 text-[26px] text-bright">
                  {streams.length} ready to play
                </h2>
              </div>
            </header>

            {streams.length ? (
              <ul className="divide-y divide-line border border-line">
                {streams.map((s, i) => (
                  <li key={`${s.link}-${i}`}>
                    <a
                      href={s.link}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-panel"
                    >
                      <span className="font-mono text-[11px] tabular text-dimmer">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {s.image && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={s.image} alt="" className="h-14 w-10 border border-line object-cover" />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14.5px] text-bright">{s.title}</span>
                        <span className="micro">
                          {s.type === "movie" ? "Movie" : "Series"}
                          {s.rating ? ` · ${Number(s.rating).toFixed(1)}` : ""}
                        </span>
                      </span>
                      <span className="micro !text-signal">open →</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="border border-dashed border-line px-4 py-6 text-[13.5px] text-dimmer">
                {streamNote ?? "The stream index has no entry for that query yet."}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
