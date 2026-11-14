"use client";

import { Masonry, estimateTextHeight, type MasonryItem } from "@/components/gallery/Masonry";
import { MediaCard, cardRatio, cardText, cardFeature, captionHeight, type CardEntity } from "@/components/gallery/MediaCard";

/** The public wall: the same cards as the gallery, read-only. */
export function ProfileWall({ items }: { items: CardEntity[] }) {
  const list: MasonryItem[] = items.map((e) => {
    const text = cardText(e);
    const quote = e.kind === "text" && !!(e.attributes as { isQuote?: boolean }).isQuote;
    return {
      id: e.id,
      ratio: cardRatio(e),
      caption: captionHeight(e),
      feature: cardFeature(e),
      estimate: (w: number) => (text ? Math.min(w * 1.35, quote ? estimateTextHeight(text, w, 20, 27, 44, 8) : estimateTextHeight(text, w, 17, 27, 44, 9)) : 150),
      render: (w: number) => <MediaCard e={e} width={w} onOpen={() => {}} />,
    };
  });
  return <Masonry items={list} gap={24} targetColumn={248} />;
}
