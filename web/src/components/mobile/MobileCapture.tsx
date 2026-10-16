"use client";

/**
 * Mobile capture — the fewest possible actions from "I noticed this" to "it is in my archive".
 * Four entry points: camera, photo library, link, note. Everything saves immediately and lands on the canvas;
 * the user can refine later on a larger screen. Shares from the OS share sheet arrive via /capture/share.
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, KIND_COLORS } from "@/lib/client";
import { KIND_LABEL } from "@/lib/capture/classify";
import type { Entity } from "@/lib/db/schema";
import type { EntityCandidate } from "@/lib/providers/types";

type Toast = { kind: "ok" | "err"; text: string } | null;

export function MobileCapture({ recent, savedIds, error, pendingShare }: { recent: Entity[]; savedIds: string[]; error: string | null; pendingShare: string | null }) {
  const router = useRouter();
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"idle" | "link" | "note">(() => (pendingShare ? (/^https?:\/\//.test(pendingShare) ? "link" : "note") : "idle"));
  const [value, setValue] = useState(pendingShare ?? "");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast>(savedIds.length ? { kind: "ok", text: `Saved ${savedIds.length} item${savedIds.length > 1 ? "s" : ""} from your share.` } : error ? { kind: "err", text: error } : null);
  const [candidates, setCandidates] = useState<EntityCandidate[] | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    try {
      let n = 0;
      for (const f of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("placeOnCanvas", "true");
        await api("/api/capture/upload", { method: "POST", body: fd });
        n++;
      }
      setToast({ kind: "ok", text: `Saved ${n} photo${n > 1 ? "s" : ""}.` });
      router.refresh();
    } catch (e) {
      setToast({ kind: "err", text: (e as Error).message });
    } finally {
      setBusy(false);
      if (cameraRef.current) cameraRef.current.value = "";
      if (libraryRef.current) libraryRef.current.value = "";
    }
  }

  async function submit() {
    const v = value.trim();
    if (!v) return;
    setBusy(true);
    try {
      const r = await api<{ candidates: EntityCandidate[] }>("/api/capture/resolve", { method: "POST", json: { input: v, kind: mode === "note" ? "text" : "any" } });
      const providerBacked = r.candidates.filter((c) => c.provider !== "manual");
      if (mode === "note" || providerBacked.length <= 1 || r.candidates[0].kind === "url") {
        await save(r.candidates[0]);
      } else {
        setCandidates(r.candidates.slice(0, 5));
      }
    } catch (e) {
      setToast({ kind: "err", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function save(c: EntityCandidate) {
    setBusy(true);
    try {
      const s = await api<{ entity: { title: string } }>("/api/capture/save", { method: "POST", json: { candidate: c, rawInput: value, placeOnCanvas: true } });
      setToast({ kind: "ok", text: `Saved “${s.entity.title}”.` });
      setValue("");
      setCandidates(null);
      setMode("idle");
      router.refresh();
    } catch (e) {
      setToast({ kind: "err", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-4 pb-28 pt-5" data-testid="mobile-capture">
      <header className="mb-5 flex items-center justify-between">
        <Link href="/w/home" className="text-[15px] font-semibold tracking-[0.12em]">
          MOTIVE
        </Link>
        <span className="label">Capture</span>
      </header>

      {toast && (
        <div className={`mb-4 rounded px-3 py-2 text-sm ${toast.kind === "ok" ? "bg-ink text-paper" : "bg-accent text-paper"}`} role="status" data-testid="mobile-toast">
          {toast.text}
        </div>
      )}

      {mode === "idle" && !candidates && (
        <div className="grid grid-cols-2 gap-3">
          <button className="card flex aspect-square flex-col items-start justify-end p-4 text-left hover:border-ink" onClick={() => cameraRef.current?.click()} disabled={busy} data-testid="mobile-camera">
            <span className="t-title">Camera</span>
            <span className="text-xs text-ink-2">Photograph a thing, a room, a page.</span>
          </button>
          <button className="card flex aspect-square flex-col items-start justify-end p-4 text-left hover:border-ink" onClick={() => libraryRef.current?.click()} disabled={busy} data-testid="mobile-library">
            <span className="t-title">Photos</span>
            <span className="text-xs text-ink-2">Pick from your library.</span>
          </button>
          <button className="card flex aspect-square flex-col items-start justify-end p-4 text-left hover:border-ink" onClick={() => setMode("link")} disabled={busy} data-testid="mobile-link">
            <span className="t-title">Link</span>
            <span className="text-xs text-ink-2">Paste a page, a video, a track.</span>
          </button>
          <button className="card flex aspect-square flex-col items-start justify-end p-4 text-left hover:border-ink" onClick={() => setMode("note")} disabled={busy} data-testid="mobile-note">
            <span className="t-title">Note</span>
            <span className="text-xs text-ink-2">A line, a quote, a feeling.</span>
          </button>
        </div>
      )}
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => upload(e.target.files)} />
      <input ref={libraryRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => upload(e.target.files)} />

      {mode !== "idle" && !candidates && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label className="label">{mode === "link" ? "Link or title" : "Note"}</label>
          {mode === "link" ? (
            <input className="input text-base" autoFocus inputMode="url" placeholder="https://… or a film, a song, a place" value={value} onChange={(e) => setValue(e.target.value)} data-testid="mobile-input" />
          ) : (
            <textarea className="input min-h-[140px] text-base" autoFocus placeholder="What caught you?" value={value} onChange={(e) => setValue(e.target.value)} data-testid="mobile-input" />
          )}
          <div className="flex gap-2">
            <button className="btn btn-primary flex-1 justify-center py-3" type="submit" disabled={busy || !value.trim()} data-testid="mobile-submit">
              {busy ? "…" : "Save"}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => { setMode("idle"); setValue(""); }}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {candidates && (
        <div>
          <div className="label mb-2">Which one?</div>
          <ul className="space-y-2">
            {candidates.map((c, i) => (
              <li key={i}>
                <button className="card flex w-full items-center gap-3 p-2 text-left hover:border-ink" onClick={() => save(c)} disabled={busy} data-testid="mobile-candidate">
                  {c.coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.coverUrl} alt="" className="h-14 w-14 flex-none rounded object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="h-14 w-14 flex-none rounded" style={{ background: KIND_COLORS[c.kind], opacity: 0.25 }} />
                  )}
                  <div className="min-w-0">
                    <div className="kind" style={{ color: KIND_COLORS[c.kind] }}>
                      {KIND_LABEL[c.kind]}
                      {c.year ? ` · ${c.year}` : ""}
                    </div>
                    <div className="truncate text-sm font-medium">{c.title}</div>
                    {c.subtitle && <div className="truncate text-xs text-ink-2">{c.subtitle}</div>}
                  </div>
                </button>
              </li>
            ))}
          </ul>
          <button className="btn btn-ghost mt-3" onClick={() => setCandidates(null)}>
            Back
          </button>
        </div>
      )}

      <section className="mt-8">
        <div className="label mb-2">Recently kept</div>
        {recent.length === 0 ? (
          <p className="text-sm text-ink-2">Your first capture will appear here.</p>
        ) : (
          <ul className="grid grid-cols-3 gap-2">
            {recent.map((e) => (
              <li key={e.id} className="min-w-0">
                <Link href={`/w/entity/${e.id}`} className="block" data-testid="mobile-recent">
                  {e.coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={e.coverUrl} alt={e.title} className="aspect-square w-full rounded object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="serif flex aspect-square items-end overflow-hidden break-words rounded bg-paper-3 p-2 text-sm leading-tight text-ink-2">{e.title}</div>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
