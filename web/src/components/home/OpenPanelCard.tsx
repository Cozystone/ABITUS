"use client";

import { useShell } from "@/components/shell/ShellContext";
import { MediaCard, type CardEntity } from "@/components/gallery/MediaCard";

export function OpenPanelCard({ e }: { e: CardEntity }) {
  const { openPanel } = useShell();
  return <MediaCard e={e} width={240} onOpen={() => openPanel(e.id)} />;
}
