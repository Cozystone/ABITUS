"use client";

import { useShell } from "@/components/shell/ShellContext";
import { MediaCard, type CardEntity } from "@/components/gallery/MediaCard";

export function OpenPanelCard({ e }: { e: CardEntity }) {
  const { openPanel } = useShell();
  return (
    <div style={{ width: 220 }}>
      <MediaCard e={e} width={220} onOpen={() => openPanel(e.id)} />
    </div>
  );
}
