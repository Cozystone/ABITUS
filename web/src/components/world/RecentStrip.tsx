"use client";

import { useShell } from "@/components/shell/ShellContext";
import { MediaCard, type CardEntity } from "@/components/gallery/MediaCard";

/** Horizontal strip of recent items; cards open the contextual panel. */
export function RecentStrip({ entities }: { entities: CardEntity[] }) {
  const { openPanel } = useShell();
  return (
    <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 scrollbar-thin md:-mx-6 md:px-6" data-testid="recent-strip">
      {entities.map((e) => (
        <div key={e.id} className="w-44 flex-none md:w-52">
          <MediaCard e={e} width={208} onOpen={() => openPanel(e.id)} />
        </div>
      ))}
    </div>
  );
}
