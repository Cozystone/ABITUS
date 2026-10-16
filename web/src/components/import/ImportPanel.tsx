"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useShell } from "@/components/shell/ShellContext";

export type JobView = {
  id: string;
  source: string;
  fileName: string;
  status: "queued" | "running" | "done" | "failed";
  total: number;
  processed: number;
  created: number;
  duplicates: number;
  failed: number;
  skipped: number;
  notes: string[];
  errors: string[];
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
};

const SOURCES: { id: string; title: string; how: string; accept: string; status: "ready" }[] = [
  { id: "bookmarks", title: "Browser bookmarks", how: "Chrome / Firefox / Safari / Edge → Bookmarks → Export (an .html file).", accept: ".html,.htm,.zip", status: "ready" },
  { id: "letterboxd", title: "Letterboxd", how: "Settings → Import & Export → Export your data (ZIP), or any watched / diary / ratings CSV.", accept: ".csv,.zip", status: "ready" },
  { id: "spotify", title: "Spotify", how: "Account → Privacy → Download your data → Account data (ZIP with YourLibrary.json and Playlist*.json). Spotify delivers it within a few days.", accept: ".json,.zip", status: "ready" },
  { id: "list", title: "A plain list", how: "One item per line (\"film: Stalker (1979)\", a URL, a thing) or a CSV with title, kind, year columns.", accept: ".txt,.csv,.md", status: "ready" },
];

const UNAVAILABLE = [
  { title: "Spotify / YouTube / Apple Music accounts", why: "Official APIs cap new apps at a few test users or need a verified partner application; file export works today." },
  { title: "Pinterest boards", why: "Needs a manual app review with a business account; use \"Request your data\" from Pinterest settings for now (parser planned)." },
  { title: "Instagram saved posts", why: "No official API exposes saved posts; Meta's \"Download your information\" export is the path (parser planned)." },
  { title: "Google Photos", why: "Only a photo picker is allowed by Google; bulk library import is not permitted." },
];

export function ImportPanel({ initialJobs }: { initialJobs: JobView[] }) {
  const [jobs, setJobs] = useState<JobView[]>(initialJobs);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enrich, setEnrich] = useState<{ running: boolean; done: number; remaining: number | null; last?: string }>({ running: false, done: 0, remaining: null });
  const { bump } = useShell();
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});

  // poll unfinished jobs
  useEffect(() => {
    const open = jobs.filter((j) => j.status === "queued" || j.status === "running");
    if (!open.length) return;
    const t = setTimeout(async () => {
      const next = await Promise.all(open.map((j) => fetch(`/api/import/${j.id}`).then((r) => r.json()).then((x) => x.job as JobView).catch(() => j)));
      setJobs((prev) => prev.map((j) => next.find((n) => n.id === j.id) ?? j));
      if (next.some((n) => n.status === "done")) bump();
    }, 1500);
    return () => clearTimeout(t);
  }, [jobs, bump]);

  async function upload(source: string, file: File) {
    setBusy(source);
    setError(null);
    try {
      const fd = new FormData();
      fd.set("source", source);
      fd.set("file", file);
      const res = await fetch("/api/import", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? res.statusText);
      setJobs((prev) => [j.job as JobView, ...prev]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function runEnrich() {
    setEnrich((s) => ({ ...s, running: true }));
    try {
      for (let i = 0; i < 40; i++) {
        const r = await fetch("/api/import/enrich?limit=8", { method: "POST" }).then((x) => x.json());
        const matched = (r.results as { status: string; title: string }[]).filter((x) => x.status === "done").length;
        setEnrich((s) => ({ running: true, done: s.done + matched, remaining: r.remaining, last: r.results.at(-1)?.title }));
        if (!r.remaining) break;
      }
      bump();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnrich((s) => ({ ...s, running: false }));
    }
  }

  return (
    <div className="mt-6 space-y-6">
      <section className="grid gap-3 sm:grid-cols-2" data-testid="import-sources">
        {SOURCES.map((s) => (
          <div key={s.id} className="card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="t-h">{s.title}</h2>
              <span className="label">file export</span>
            </div>
            <p className="t-small mt-1 text-ink-2">{s.how}</p>
            <input
              ref={(el) => {
                inputs.current[s.id] = el;
              }}
              type="file"
              accept={s.accept}
              className="hidden"
              data-testid={`import-file-${s.id}`}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void upload(s.id, f);
                e.target.value = "";
              }}
            />
            <button className="btn btn-primary mt-3" type="button" disabled={busy === s.id} onClick={() => inputs.current[s.id]?.click()} data-testid={`import-pick-${s.id}`}>
              {busy === s.id ? "Reading…" : "Choose file"}
            </button>
          </div>
        ))}
      </section>
      {error && (
        <p className="t-small text-accent" role="alert" data-testid="import-error">
          {error}
        </p>
      )}

      {jobs.length > 0 && (
        <section data-testid="import-jobs">
          <div className="label">Imports</div>
          <ul className="mt-2 space-y-2">
            {jobs.map((j) => {
              const pct = j.total ? Math.round((j.processed / j.total) * 100) : 100;
              return (
                <li key={j.id} className="card p-4" data-testid="import-job" data-status={j.status}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <span className="kind">{j.source}</span> <span className="t-body">{j.fileName}</span>
                    </div>
                    <span className="t-small text-ink-2">{new Date(j.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-surface-2">
                    <div className="h-full bg-ink transition-[width]" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="t-small mt-2 text-ink-2" data-testid="import-summary">
                    {j.status === "done" ? "Done" : j.status === "failed" ? "Failed" : "Importing"} · {j.processed}/{j.total} · <span data-testid="import-created">{j.created}</span> new · {j.duplicates} already in your world
                    {j.failed ? ` · ${j.failed} failed` : ""}
                    {j.skipped ? ` · ${j.skipped} skipped in file` : ""}
                  </p>
                  {j.notes.map((n, i) => (
                    <p key={i} className="t-small mt-1 text-warn">
                      {n}
                    </p>
                  ))}
                  {j.errors.slice(0, 3).map((n, i) => (
                    <p key={i} className="t-small mt-1 text-accent">
                      {n}
                    </p>
                  ))}
                  {j.status === "done" && j.created > 0 && (
                    <Link className="btn mt-3" href="/w/world?view=gallery">
                      See them in Gallery →
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="card p-4" data-testid="import-enrich">
        <div className="label">Identify imported items</div>
        <p className="t-small mt-1 text-ink-2">
          Films, music and links come in as names. MOTIVE looks them up in MusicBrainz, Wikidata/TMDB and the page itself, and only fills in covers, years and facts when the titles agree. Runs in small batches; you can leave and come back.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button className="btn" type="button" onClick={runEnrich} disabled={enrich.running} data-testid="import-enrich-run">
            {enrich.running ? "Identifying…" : "Identify now"}
          </button>
          {enrich.remaining !== null && (
            <span className="t-small text-ink-2" role="status" data-testid="import-enrich-status">
              {enrich.done} identified · {enrich.remaining} waiting{enrich.last ? ` · last: ${enrich.last}` : ""}
            </span>
          )}
        </div>
      </section>

      <section>
        <div className="label">Not available yet (and why)</div>
        <ul className="mt-2 space-y-2">
          {UNAVAILABLE.map((u) => (
            <li key={u.title} className="t-small text-ink-2">
              <span className="text-ink">{u.title}</span> — {u.why}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
