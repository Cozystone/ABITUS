import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getDb, schema } from "@/lib/db/client";
import { eq, desc } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * Studio — where taste becomes things. Honest scope: what works today is listed as working; everything else is a
 * labelled plan with no fake buttons.
 */
export default async function StudioPage() {
  const user = await requireUser();
  const db = await getDb();
  const canvases = await db.select().from(schema.canvasDocuments).where(eq(schema.canvasDocuments.workspaceId, user.workspaceId)).orderBy(desc(schema.canvasDocuments.updatedAt));
  const TOOLS = [
    { title: "Research board", status: "available", text: "Arrange sources, frames, notes and connections on an infinite board. Export is the board itself for now.", href: "/w/world?view=board" },
    { title: "Data export", status: "available", text: "Download your whole archive as JSON — entities, sources, relations, canvases, experiences.", href: "/api/export" },
    { title: "Import", status: "available", text: "Bring in browser bookmarks, a Letterboxd export, a Spotify data package or a plain list; every item keeps its source.", href: "/w/import" },
    { title: "Editorial board", status: "planned", text: "A fixed-page layout generated from a board selection, exportable as an image or PDF." },
    { title: "Taste Portrait", status: "planned", text: "An image or collage built from what you keep. Needs an image model and a cost plan before it ships." },
    { title: "Taste Translation", status: "planned", text: "Turn what you like into choices: a weekend, a room, a reading list — with reasons." },
    { title: "Cultural research", status: "planned", text: "Deep-dive dossiers on a movement, a maker or a material, built from your archive outward." },
    { title: "Image / video generation", status: "planned", text: "Only with explicit provider cost and an honest label on every generated artefact." },
    { title: "Life design", status: "planned", text: "Small experiments you choose, tracked by what you actually did." },
  ] as const;
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 md:px-6" data-testid="studio">
      <h1 className="t-display">Studio</h1>
      <p className="t-body mt-2 max-w-xl text-ink-2">Turn taste into things. Two tools work today; the rest are listed so you know where this goes, not to be clicked.</p>
      {canvases.length > 0 && (
        <section className="mt-6">
          <div className="label mb-2">Your boards</div>
          <ul className="flex flex-wrap gap-2">
            {canvases.map((c) => (
              <li key={c.id}>
                <Link href={`/w/world?view=board&canvas=${c.id}`} className="btn">
                  {c.name} <span className="text-ink-3">{new Date(c.updatedAt).toLocaleDateString()}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ul className="mt-6 grid gap-3 sm:grid-cols-2">
        {TOOLS.map((t) => (
          <li key={t.title} className={`card p-4 ${t.status === "planned" ? "opacity-80" : ""}`} data-status={t.status}>
            <div className="flex items-center gap-2">
              <h2 className="t-h">{t.title}</h2>
              <span className={`label rounded px-1.5 py-0.5 ${t.status === "available" ? "bg-ink text-bg" : "bg-surface-2"}`}>{t.status === "available" ? "works" : "planned"}</span>
            </div>
            <p className="t-small mt-1 text-ink-2">{t.text}</p>
            {"href" in t && (
              <Link href={t.href} className="btn mt-3" prefetch={false}>
                Open
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
