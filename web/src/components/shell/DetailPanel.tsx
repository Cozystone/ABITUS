"use client";

/**
 * Contextual right panel: the selected item's details, provenance, relations by layer, notes and AI hypotheses that
 * cite it. Opens only on selection; closes with Esc or the × button. Focus moves into the panel when it opens.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useShell } from "./ShellContext";
import { api, KIND_COLORS } from "@/lib/client";
import { KIND_LABEL } from "@/lib/capture/classify";
import { predicateLabel } from "@/lib/ontology/predicates";
import type { Entity, Relation, Source } from "@/lib/db/schema";

interface Detail {
  entity: Entity;
  relations: Relation[];
  neighbors: Entity[];
  source: Source | null;
}

export function DetailPanel({ entityId }: { entityId: string }) {
  const { closePanel, bump } = useShell();
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLElement>(null);

  // The panel is remounted per entity (key={entityId} in AppShell), so state starts fresh without resets here.
  useEffect(() => {
    let alive = true;
    api<Detail>(`/api/entities/${entityId}`)
      .then((x) => alive && setD(x))
      .catch((e) => alive && setErr((e as Error).message));
    return () => {
      alive = false;
    };
  }, [entityId]);

  useEffect(() => {
    ref.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") closePanel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closePanel, entityId]);

  async function addToBoard() {
    setBusy(true);
    try {
      await api("/api/board/add", { method: "POST", json: { entityId } });
      bump();
    } finally {
      setBusy(false);
    }
  }
  async function logExperience() {
    if (!note.trim()) return;
    setBusy(true);
    try {
      await api("/api/experiences", { method: "POST", json: { entityId, note, reaction: "liked" } });
      setNote("");
      bump();
    } finally {
      setBusy(false);
    }
  }

  const e = d?.entity;
  const text = e && (e.kind === "text" || e.kind === "note") ? ((e.attributes as { text?: string }).text ?? e.description) : null;
  const byLayer = (layer: string) => (d?.relations ?? []).filter((r) => r.layer === layer && r.status !== "rejected");
  const nmap = new Map((d?.neighbors ?? []).map((n) => [n.id, n]));

  return (
    <aside
      ref={ref}
      tabIndex={-1}
      className="slide-in fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-line bg-bg shadow-[var(--shadow-2)] outline-none md:static md:w-[380px] md:shrink-0 md:shadow-none"
      aria-label="Item details"
      data-testid="detail-panel"
    >
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <span className="label">Details</span>
        {e && (
          <Link href={`/w/entity/${e.id}`} className="t-small ml-auto text-ink-2 hover:text-ink hover:underline">
            Open full page
          </Link>
        )}
        <button className="btn btn-ghost -mr-2 h-8 w-8 justify-center px-0" onClick={closePanel} aria-label="Close details" data-testid="detail-close">
          ×
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 py-4 scrollbar-thin">
        {err && <p className="t-small text-accent">{err}</p>}
        {!d && !err && (
          <div className="space-y-3">
            <div className="skeleton h-48 w-full" />
            <div className="skeleton h-5 w-2/3" />
            <div className="skeleton h-4 w-1/2" />
          </div>
        )}
        {e && (
          <>
            {e.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={e.coverUrl} alt={e.title} className="w-full rounded-[var(--r-2)] bg-surface object-contain" style={{ maxHeight: 320 }} referrerPolicy="no-referrer" />
            ) : text ? (
              <blockquote className="serif rounded-[var(--r-2)] bg-surface p-5 text-[18px] leading-7">{text}</blockquote>
            ) : null}
            <div className="kind mt-4" style={{ color: KIND_COLORS[e.kind] }}>
              {KIND_LABEL[e.kind]}
              {e.year ? ` · ${e.year}` : ""}
              {e.privacy === "excluded_from_ai" ? " · excluded from AI" : ""}
            </div>
            <h2 className="t-title mt-1" data-testid="detail-title">
              {e.title}
            </h2>
            {e.subtitle && <p className="t-small mt-0.5 text-ink-2">{e.subtitle}</p>}
            {e.description && !text && <p className="t-body mt-3 text-ink-2">{e.description}</p>}
            {e.tags.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1">
                {e.tags.slice(0, 10).map((t) => (
                  <Link key={t} href={`/w/world?view=gallery&q=${encodeURIComponent(t)}`} className="rounded bg-surface px-1.5 py-0.5 text-[12px] text-ink-2 hover:text-ink">
                    {t}
                  </Link>
                ))}
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="btn" onClick={addToBoard} disabled={busy} data-testid="detail-add-board">
                Add to board
              </button>
              <Link className="btn btn-ghost" href={`/w/world?view=constellation&focus=${e.id}`}>
                See connections
              </Link>
            </div>

            <section className="mt-6">
              <div className="label">Provenance</div>
              <p className="t-small mt-1 text-ink-2">
                {d.source ? (
                  <>
                    {d.source.kind} via <b className="text-ink">{d.source.provider}</b>
                    {d.source.url && (
                      <>
                        {" · "}
                        <a className="underline" href={d.source.url} target="_blank" rel="noreferrer noopener">
                          source
                        </a>
                      </>
                    )}
                    <span className="ml-1 text-ink-3">{new Date(d.source.createdAt).toLocaleDateString()}</span>
                  </>
                ) : (
                  "Entered by you."
                )}
              </p>
            </section>

            {(["world", "personal", "interpretation"] as const).map((layer) => {
              const rels = byLayer(layer);
              if (!rels.length) return null;
              return (
                <section key={layer} className="mt-5">
                  <div className="label">
                    {layer === "world" ? "Facts" : layer === "personal" ? "Your links" : "Interpretations"} <span className="text-ink-3">{rels.length}</span>
                  </div>
                  <ul className="mt-1 space-y-1">
                    {rels.slice(0, 12).map((r) => {
                      const other = r.fromEntityId === e.id ? r.toEntityId : r.fromEntityId;
                      return (
                        <li key={r.id} className="t-small flex items-baseline gap-2">
                          <span className="w-24 shrink-0 truncate text-ink-3">{predicateLabel(r.predicate)}</span>
                          <Link href={`/w/entity/${other}`} className="truncate hover:underline">
                            {nmap.get(other)?.title ?? other}
                          </Link>
                          {r.status === "proposed" && <span className="text-[11px] text-ink-3">proposed</span>}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}

            <section className="mt-6">
              <div className="label">Lived</div>
              <textarea className="input mt-1 min-h-[72px]" placeholder="What happened when you actually tried it?" value={note} onChange={(ev) => setNote(ev.target.value)} />
              <button className="btn mt-2" onClick={logExperience} disabled={busy || !note.trim()}>
                Save experience
              </button>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
