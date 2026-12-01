"use client";

import { useShell } from "@/components/shell/ShellContext";
import { MediaCard, cardRatio, type CardEntity } from "@/components/gallery/MediaCard";

/** A contact-sheet strip of recent items: frameless, top-aligned, each at its own proportion; cards open the panel. */
export function RecentStrip({ entities, testid = "recent-strip", level = false }: { entities: CardEntity[]; testid?: string; level?: boolean }) {
  const { openPanel } = useShell();
  return (
    <div className="-mx-4 flex items-start gap-5 overflow-x-auto px-4 pb-3 scrollbar-thin md:-mx-8 md:px-8" data-testid={testid}>
      {entities.map((e) => {
        const text = e.kind === "text" || e.kind === "note" || e.kind === "experience";
        const ratio = cardRatio(e);
        const w = level && ratio ? Math.round(156 / ratio) : text ? 248 : 196;
        return (
          <div key={e.id} className="flex-none" style={{ width: w }}>
            <MediaCard e={e} width={w} onOpen={() => !e.sample && openPanel(e.id)} />
          </div>
        );
      })}
    </div>
  );
}
