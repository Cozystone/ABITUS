"use client";

/** Search results: the thing itself, what it brings to mind (mixed kinds, each with its reason), and the context around it. */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useShell, useT } from "@/components/shell/ShellContext";
import { Masonry, estimateTextHeight, type MasonryItem } from "@/components/gallery/Masonry";
import { MediaCard, cardRatio, cardText, captionHeight, type CardEntity } from "@/components/gallery/MediaCard";

type Hit = { entity: CardEntity; why: string };
export interface SearchView {
  query: string;
  direct: Hit[];
  associated: Hit[];
  context: Hit[];
}

function toItems(hits: Hit[], open: (id: string) => void): MasonryItem[] {
  return hits.map(({ entity: e }) => {
    const text = cardText(e);
    const quote = e.kind === "text" && !!(e.attributes as { isQuote?: boolean }).isQuote;
    return {
      id: e.id,
      ratio: cardRatio(e),
      caption: captionHeight(e),
      estimate: (w: number) => (text ? Math.min(w * 1.35, quote ? estimateTextHeight(text, w, 20, 27, 44, 8) : estimateTextHeight(text, w, 17, 27, 44, 9)) : 150),
      render: (w: number) => <MediaCard e={e} width={w} onOpen={() => open(e.id)} />,
    };
  });
}

export function SearchResults({ result }: { result: SearchView }) {
  const { openPanel } = useShell();
  const { locale } = useT();
  const ko = locale === "ko";
  const router = useRouter();
  const [q, setQ] = useState(result.query);
  const nothing = !result.direct.length && !result.associated.length && !result.context.length;
  return (
    <div>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          router.push(`/w/search?q=${encodeURIComponent(q.trim())}`);
        }}
      >
        <input className="t-display w-full border-0 border-b border-line bg-transparent pb-3 outline-none placeholder:text-ink-3/50 focus:border-ink" value={q} onChange={(e) => setQ(e.target.value)} placeholder={ko ? "무엇이 떠오르나요" : "What comes to mind"} aria-label={ko ? "검색" : "Search"} autoFocus data-testid="search-input" />
      </form>
      {result.query && nothing && <p className="t-body mt-8 text-ink-3">{ko ? "아직 닿는 것이 없어요." : "Nothing here touches that yet."}</p>}
      {result.context.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-1.5" data-testid="search-context">
          {result.context.map(({ entity: e }) => (
            <button key={e.id} className="chip" onClick={() => router.push(`/w/search?q=${encodeURIComponent(e.title)}`)}>
              {e.title}
            </button>
          ))}
        </div>
      )}
      {result.direct.length > 0 && (
        <section className="mt-8" data-testid="search-direct">
          <Masonry items={toItems(result.direct, openPanel)} gap={24} targetColumn={220} />
        </section>
      )}
      {result.associated.length > 0 && (
        <section className="mt-12 border-t border-line pt-4" data-testid="search-associated">
          <Masonry items={toItems(result.associated, openPanel)} gap={24} targetColumn={220} />
        </section>
      )}
    </div>
  );
}
