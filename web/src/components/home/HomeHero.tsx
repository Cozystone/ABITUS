"use client";
import Link from "next/link";

import { useShell } from "@/components/shell/ShellContext";

export function HomeHero({ name, count, empty }: { name: string; count: number; empty: boolean }) {
  const { openCapture } = useShell();
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening";
  return (
    <section className="flex flex-wrap items-end justify-between gap-4" data-testid="home-hero">
      <div>
        <p className="label">{greet}, {name}</p>
        <h1 className="t-display mt-1">{empty ? "Follow what moves you." : `${count} thing${count === 1 ? "" : "s"} in your world.`}</h1>
        <p className="t-body mt-2 max-w-xl text-ink-2">{empty ? "Less scrolling, more living. Keep the things that catch you — a link, a photo, a line — and MOTIVE shows how they connect and where they lead." : "One archive, four ways to look at it. Capture something today, or pick up a thread."}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={() => openCapture()} data-testid="home-capture">
          Capture something
        </button>
        <Link className="btn" href="/w/import" data-testid="home-import">
          Bring what you already have
        </Link>
      </div>
    </section>
  );
}
