"use client";

/**
 * Contextual right panel: the selected item's details, provenance, relations by layer, one-tap impressions, lived
 * notes. Opens only on selection; closes with Esc or the × button. Focus moves into the panel when it opens.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ItemExplanation } from "@/components/ItemExplanation";
import { metadataText,youtubeVideo } from "@/lib/display-metadata";
import { useShell, useT } from "./ShellContext";
import { api, KIND_COLORS } from "@/lib/client";
import { predicateLabel } from "@/lib/ontology/predicates";
import { formatDate, type Key } from "@/lib/i18n";
import type { Entity, Relation, Source } from "@/lib/db/schema";

interface Detail {
  entity: Entity;
  relations: Relation[];
  neighbors: Entity[];
  source: Source | null;
  impressions?: string[];
  onProfile?: boolean;
}

export const IMPRESSIONS = ["sound", "mood", "words", "material", "memory", "look", "unknown"] as const;
export type Impression = (typeof IMPRESSIONS)[number];

export function DetailPanel({ entityId }: { entityId: string }) {
  const { closePanel, bump } = useShell();
  const { t, kind, locale } = useT();
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [impressions, setImpressions] = useState<Set<string>>(new Set());
  const [onProfile, setOnProfile] = useState(false);
  const ref = useRef<HTMLElement>(null);

  // The panel is remounted per entity (key={entityId} in AppShell), so state starts fresh without resets here.
  useEffect(() => {
    let alive = true;
    api<Detail>(`/api/entities/${entityId}`)
      .then((x) => {
        if (!alive) return;
        setD(x);
        setImpressions(new Set(x.impressions ?? []));
        setOnProfile(!!x.onProfile);
      })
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
  async function toggleImpression(facet: Impression) {
    const on = !impressions.has(facet);
    setImpressions((s) => {
      const n = new Set(s);
      if (on) n.add(facet);
      else n.delete(facet);
      return n;
    });
    try {
      await api("/api/impressions", { method: "POST", json: { entityId, facet, on } });
    } catch {
      setImpressions((s) => {
        const n = new Set(s);
        if (on) n.delete(facet);
        else n.add(facet);
        return n;
      });
    }
  }

  const e = d?.entity;
  const video=e && youtubeVideo(e.externalIds,d?.source?.url);
  const text = e && (e.kind === "text" || e.kind === "note") ? ((e.attributes as { text?: string }).text ?? e.description) : null;
  const byLayer = (layer: string) => (d?.relations ?? []).filter((r) => r.layer === layer && r.status !== "rejected");
  const nmap = new Map((d?.neighbors ?? []).map((n) => [n.id, n]));
  const layerLabel = (layer: string) => (locale === "ko" ? (layer === "world" ? "사실" : layer === "personal" ? "내 연결" : "해석") : layer === "world" ? "Facts" : layer === "personal" ? "Your links" : "Interpretations");
  const enrichment = (e?.attributes as { enrichment?: string } | undefined)?.enrichment;

  return (
    <aside
      ref={ref}
      tabIndex={-1}
      className="slide-in fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-line bg-sheet shadow-[var(--shadow-2)] outline-none md:static md:w-[400px] md:shrink-0 md:shadow-none"
      aria-label={t("panel.title")}
      data-testid="detail-panel"
    >
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <span className="label">{t("panel.title")}</span>
        {e && (
          <Link href={`/w/entity/${e.id}`} className="t-small ml-auto text-ink-2 hover:text-ink hover:underline">
            {t("common.more")} →
          </Link>
        )}
        <button className="btn btn-ghost -mr-2 h-8 w-8 justify-center px-0" onClick={closePanel} aria-label={t("panel.close")} data-testid="detail-close">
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
            {video ? <iframe key={video} src={"https://www.youtube-nocookie.com/embed/"+video} title={e.title} allowFullScreen allow="encrypted-media; fullscreen" className="aspect-video w-full rounded-xl"/> : e.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={e.coverUrl} alt={e.title} className="w-full rounded-[var(--r-2)] bg-surface object-contain" style={{ maxHeight: 360 }} referrerPolicy="no-referrer" />
            ) : text ? (
              <blockquote className="serif rounded-[var(--r-2)] bg-surface p-5 text-[20px] leading-[1.4]">
                <span className="mb-3 block h-[3px] w-8 bg-accent" aria-hidden />
                {text}
              </blockquote>
            ) : null}
            <div className="kind mt-4" style={{ color: KIND_COLORS[e.kind] }}>
              {kind(e.kind)}
              {e.year ? ` · ${e.year}` : ""}
              {e.privacy === "excluded_from_ai" ? ` · ${t("panel.excluded")}` : ""}
              {enrichment === "pending" ? ` · ${t("status.pending")}` : ""}
            </div>
            <h2 className="t-title mt-1" data-testid="detail-title">
              {e.title}
            </h2>
            {e.subtitle && <p className="t-small mt-0.5 text-ink-2">{metadataText(e.subtitle,locale,e.attributes.descriptionKo)}</p>}
            {e.description && e.description.trim()!==e.subtitle?.trim() && !text && <p className="t-body mt-3 text-ink-2">{metadataText(e.description,locale)}</p>}
            {e.privacy!=="excluded_from_ai" && <ItemExplanation key={e.id+locale} locale={locale} entityId={e.id}/>}
            {e.tags.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1">
                {e.tags.slice(0, 10).map((tag) => (
                  <Link key={tag} href={`/w/world?view=gallery&q=${encodeURIComponent(tag)}`} className="rounded-full bg-surface px-2 py-0.5 text-[12px] text-ink-2 hover:text-ink">
                    {metadataText(tag,locale)}
                  </Link>
                ))}
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {(!!e.attributes.importJobId || d?.source?.provider?.startsWith("import:")) && <button className="btn btn-primary" disabled={busy || !!e.attributes.picked} onClick={async()=>{
                setBusy(true);
                try { await api("/api/pick",{method:"PATCH",json:{id:e.id}}); setD(prev=>prev && ({...prev,entity:{...prev.entity,attributes:{...prev.entity.attributes,picked:true}}})); bump(); }
                catch {setErr(t("common.error"));} finally {setBusy(false);}
              }}>{e.attributes.picked ? "픽함 ✓" : "나의 세계에 픽"}</button>}
              <button className="btn" onClick={addToBoard} disabled={busy} data-testid="detail-add-board">
                {t("panel.addBoard")}
              </button>
              <Link className="btn btn-ghost" href={`/w/world?view=constellation&focus=${e.id}`}>
                {t("panel.connections")}
              </Link>
              <button
                className="chip h-[38px]"
                aria-pressed={onProfile}
                onClick={async () => {
                  const next = !onProfile;
                  setOnProfile(next);
                  await api("/api/profile/items", { method: "POST", json: { entityId, on: next } }).catch(() => setOnProfile(!next));
                }}
                data-testid="detail-profile"
              >
                {locale === "ko" ? "프로필에" : "On profile"}
              </button>
            </div>

            <section className="mt-6" data-testid="impressions">
              <div className="label">{t("panel.impression")}</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {IMPRESSIONS.map((f) => (
                  <button key={f} type="button" className="chip" aria-pressed={impressions.has(f)} onClick={() => toggleImpression(f)} data-testid={`impression-${f}`}>
                    {t(`impression.${f}` as Key)}
                  </button>
                ))}
              </div>
            </section>

            <section className="mt-6">
              <div className="label">{t("panel.provenance")}</div>
              <p className="t-small mt-1 text-ink-2">
                {d.source ? (
                  <>
                    {metadataText(d.source.kind,locale)} · <b className="text-ink">{metadataText(d.source.provider,locale)}</b>
                    {d.source.url && (
                      <>
                        {" · "}
                        <a className="underline" href={d.source.url} target="_blank" rel="noreferrer noopener">
                          {locale==="ko"?"원문":"Source"}
                        </a>
                      </>
                    )}
                    <span className="ml-1 text-ink-3">{formatDate(locale, d.source.createdAt)}</span>
                  </>
                ) : locale === "ko" ? (
                  "직접 입력"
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
                    {layerLabel(layer)} <span className="text-ink-3">{rels.length}</span>
                  </div>
                  <ul className="mt-1 space-y-1">
                    {rels.slice(0, 12).map((r) => {
                      const other = r.fromEntityId === e.id ? r.toEntityId : r.fromEntityId;
                      return (
                        <li key={r.id} className="t-small flex items-baseline gap-2">
                          <span className="w-24 shrink-0 truncate text-ink-3">{predicateLabel(r.predicate, locale)}</span>
                          <Link href={`/w/entity/${other}`} className="truncate hover:underline">
                            {metadataText(nmap.get(other)?.title ?? other,locale)}
                          </Link>
                          {r.status === "proposed" && <span className="text-[11px] text-accent">{t("home.proposed")}</span>}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}

            <section className="mt-6">
              <div className="label">{t("panel.lived")}</div>
              <textarea className="input mt-1 min-h-[72px]" placeholder={t("panel.lived.placeholder")} value={note} onChange={(ev) => setNote(ev.target.value)} />
              <button className="btn mt-2" onClick={logExperience} disabled={busy || !note.trim()}>
                {t("panel.lived.save")}
              </button>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
