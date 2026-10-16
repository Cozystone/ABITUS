"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, KIND_COLORS } from "@/lib/client";
import { KIND_LABEL } from "@/lib/capture/classify";
import type { EntityCandidate } from "@/lib/providers/types";
import type { EntityKind } from "@/lib/db/schema";

const KIND_OPTIONS: (EntityKind | "any")[] = ["any", "film", "music", "album", "artist", "person", "place", "object", "artwork", "brand", "food", "text"];

interface ResolveResponse {
  candidates: EntityCandidate[];
  providersTried: string[];
  errors: string[];
}

export function CaptureBar() {
  const router = useRouter();
  const [input, setInput] = useState("");
  const [kind, setKind] = useState<EntityKind | "any">("any");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ResolveResponse | null>(null);
  const [placeOnCanvas, setPlaceOnCanvas] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function resolve() {
    if (!input.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      setResult(await api<ResolveResponse>("/api/capture/resolve", { method: "POST", json: { input, kind } }));
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function save(c: EntityCandidate) {
    setBusy(true);
    try {
      const r = await api<{ entity: { id: string; title: string }; worldRelations: number }>("/api/capture/save", { method: "POST", json: { candidate: c, rawInput: input, placeOnCanvas } });
      setMessage(`Saved “${r.entity.title}”${r.worldRelations ? ` with ${r.worldRelations} world fact${r.worldRelations > 1 ? "s" : ""}` : ""}.`);
      setResult(null);
      setInput("");
      router.refresh();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setMessage(null);
    try {
      let n = 0;
      for (const f of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("placeOnCanvas", String(placeOnCanvas));
        await api("/api/capture/upload", { method: "POST", body: fd });
        n++;
      }
      setMessage(`Uploaded ${n} image${n > 1 ? "s" : ""}.`);
      router.refresh();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="border-b border-line bg-paper-2 px-4 py-2" data-testid="capture-bar">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          resolve();
        }}
      >
        <select className="input w-auto" value={kind} onChange={(e) => setKind(e.target.value as EntityKind | "any")} aria-label="Kind hint" data-testid="capture-kind">
          {KIND_OPTIONS.map((k) => (
            <option key={k} value={k}>
              {k === "any" ? "Anything" : KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <input
          className="input min-w-[240px] flex-1"
          placeholder='Capture anything: a URL, "a quote" — author, film: In the Mood for Love, music: Blue in Green, a place, an object…'
          value={input}
          onChange={(e) => setInput(e.target.value)}
          data-testid="capture-input"
        />
        <button className="btn btn-primary" type="submit" disabled={busy || !input.trim()} data-testid="capture-submit">
          {busy ? "…" : "Capture"}
        </button>
        <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => upload(e.target.files)} data-testid="capture-file" />
        <button className="btn btn-ghost" type="button" onClick={() => fileRef.current?.click()} disabled={busy}>
          Upload image
        </button>
        <label className="flex items-center gap-1 text-xs text-ink-2">
          <input type="checkbox" checked={placeOnCanvas} onChange={(e) => setPlaceOnCanvas(e.target.checked)} /> place on canvas
        </label>
      </form>
      {message && (
        <p className="mt-2 text-sm text-ink-2" role="status" data-testid="capture-message">
          {message}
        </p>
      )}
      {result && (
        <div className="mt-3 card p-3" data-testid="capture-candidates">
          <div className="mb-2 flex items-center justify-between">
            <span className="label">
              {result.candidates.length} candidate{result.candidates.length !== 1 ? "s" : ""} · asked {result.providersTried.join(", ") || "no provider"}
            </span>
            <button className="btn btn-ghost" type="button" onClick={() => setResult(null)}>
              Close
            </button>
          </div>
          {result.errors.length > 0 && <p className="mb-2 text-xs text-warn">{result.errors.join(" · ")}</p>}
          <ul className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
            {result.candidates.map((c, i) => (
              <li key={i} className="flex gap-3 rounded border border-line bg-paper p-2">
                {c.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.coverUrl} alt="" className="h-16 w-16 flex-none rounded object-cover" referrerPolicy="no-referrer" />
                ) : (
                  <div className="h-16 w-16 flex-none rounded" style={{ background: KIND_COLORS[c.kind] ?? "#999", opacity: 0.25 }} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="kind" style={{ color: KIND_COLORS[c.kind] }}>
                    {KIND_LABEL[c.kind]} · {c.provider}
                    {c.year ? ` · ${c.year}` : ""}
                  </div>
                  <div className="truncate text-sm font-medium" title={c.title}>
                    {c.title}
                  </div>
                  {c.subtitle && <div className="truncate text-xs text-ink-2">{c.subtitle}</div>}
                  <button className="btn mt-1" type="button" onClick={() => save(c)} disabled={busy} data-testid="capture-save">
                    Save
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
