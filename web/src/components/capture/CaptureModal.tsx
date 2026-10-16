"use client";

/**
 * Global Capture (⌘K / Ctrl+K / top-bar button / bottom-bar +): one field, type inferred from the input;
 * paste or drop images; confirmation only when the catalogue match is ambiguous. States: idle → looking → choose →
 * saving → saved/failed. Uses the existing Universal Capture backend.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useShell, useT } from "@/components/shell/ShellContext";
import { api, KIND_COLORS } from "@/lib/client";
import { classifyInput } from "@/lib/capture/classify";
import type { EntityCandidate } from "@/lib/providers/types";

type Phase = "idle" | "looking" | "choose" | "saving" | "saved" | "failed";

export function CaptureModal() {
  const { closeCapture, capturePreset, bump } = useShell();
  const { t, kind } = useT();
  const router = useRouter();
  const [value, setValue] = useState(capturePreset);
  const [phase, setPhase] = useState<Phase>("idle");
  const [candidates, setCandidates] = useState<EntityCandidate[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [placeOnBoard, setPlaceOnBoard] = useState(true);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") closeCapture();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeCapture]);

  const guess = value.trim() ? classifyInput(value) : null;
  const guessLabel = !guess ? null : guess.type === "url" ? kind("url") : guess.type === "quote" ? kind("text") : guess.type === "text" ? kind("note") : guess.hint === "any" ? `${kind("film")} · ${kind("music")} · ${kind("place")} · ${kind("object")}` : kind(guess.hint);

  async function uploadFiles(files: FileList | File[]) {
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (!list.length) return;
    setPhase("saving");
    setMessage(`${t("capture.saving")} ${list.length}`);
    try {
      for (const f of list) {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("placeOnCanvas", String(placeOnBoard));
        await api("/api/capture/upload", { method: "POST", body: fd });
      }
      done(`${t("capture.saved")} · ${list.length}`);
    } catch (e) {
      fail((e as Error).message);
    }
  }

  function done(text: string) {
    setPhase("saved");
    setMessage(text);
    setValue("");
    setCandidates([]);
    bump();
    router.refresh();
    setTimeout(() => {
      closeCapture();
    }, 900);
  }
  function fail(text: string) {
    setPhase("failed");
    setMessage(text);
  }

  async function submit() {
    const v = value.trim();
    if (!v) return;
    setPhase("looking");
    setMessage(null);
    try {
      // save-first: if the catalogues take longer than ~1.5 s, keep the item as typed and identify it in the background
      const resolve = api<{ candidates: EntityCandidate[]; errors: string[] }>("/api/capture/resolve", { method: "POST", json: { input: v } });
      const r = await Promise.race([resolve, new Promise<null>((res) => setTimeout(() => res(null), 1500))]);
      if (!r) {
        const hint = guess && guess.type === "lookup" && guess.hint !== "any" ? guess.hint : "object";
        await save({ kind: hint, title: v.slice(0, 200), externalIds: {}, attributes: { rawInput: v, enrichment: "pending" }, provider: "manual", confidence: 0.3 });
        return;
      }
      const real = r.candidates.filter((c) => c.provider !== "manual");
      const first = r.candidates[0];
      // unambiguous: a URL, a note/quote, or a single catalogue match → save straight away
      if (first.kind === "url" || first.kind === "text" || first.kind === "note" || real.length <= 1) {
        await save(first);
      } else {
        setCandidates(r.candidates.slice(0, 6));
        setPhase("choose");
        if (r.errors.length) setMessage(r.errors.join(" · "));
      }
    } catch (e) {
      fail((e as Error).message);
    }
  }

  async function save(c: EntityCandidate) {
    setPhase("saving");
    setMessage(t("capture.saving"));
    try {
      const s = await api<{ entity: { title: string }; worldRelations: number }>("/api/capture/save", { method: "POST", json: { candidate: c, rawInput: value, placeOnCanvas: placeOnBoard } });
      done(`${t("capture.saved")} · “${s.entity.title}”${s.worldRelations ? ` · +${s.worldRelations}` : ""}`);
    } catch (e) {
      fail((e as Error).message);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/30 p-3 pt-[12vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && closeCapture()} role="presentation">
      <div
        className={`fade-up w-full max-w-xl rounded-[var(--r-3)] border bg-bg shadow-[var(--shadow-2)] ${dragging ? "border-accent" : "border-line"}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="capture-title"
        data-testid="capture-modal"
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          uploadFiles(e.dataTransfer.files);
        }}
      >
        <div className="flex items-center gap-3 px-5 pt-4">
          <h2 id="capture-title" className="t-h">
            {t("capture.title")}
          </h2>
          <span className="t-micro text-ink-3">{guessLabel ? t("capture.guess", { kind: guessLabel }) : t("capture.hint")}</span>
          <button className="btn btn-ghost ml-auto h-8 w-8 justify-center px-0" onClick={closeCapture} aria-label={t("capture.close")}>
            ×
          </button>
        </div>
        <form
          className="px-5 pb-4 pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <textarea
            ref={inputRef}
            className="input min-h-[88px] resize-none text-[16px] leading-6"
            placeholder={t("capture.placeholder")}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onPaste={(e) => {
              const files = Array.from(e.clipboardData.files ?? []);
              if (files.length) {
                e.preventDefault();
                uploadFiles(files);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            disabled={phase === "saving" || phase === "looking"}
            data-testid="capture-input"
            aria-describedby="capture-help"
          />
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => e.target.files && uploadFiles(e.target.files)} data-testid="capture-file" />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button className="btn btn-primary" type="submit" disabled={!value.trim() || phase === "saving" || phase === "looking"} data-testid="capture-submit">
              {phase === "looking" ? t("capture.looking") : phase === "saving" ? t("capture.saving") : t("capture.submit")}
            </button>
            <button className="btn" type="button" onClick={() => fileRef.current?.click()} disabled={phase === "saving"}>
              Photo
            </button>
            <label className="t-small ml-auto flex items-center gap-1.5 text-ink-2">
              <input type="checkbox" checked={placeOnBoard} onChange={(e) => setPlaceOnBoard(e.target.checked)} /> {t("capture.alsoBoard")}
            </label>
          </div>
          <p id="capture-help" className="t-micro mt-2 text-ink-3">
            Enter saves · Shift+Enter for a new line · ⌘K opens this anywhere
          </p>
        </form>
        {message && (
          <p className={`mx-5 mb-4 rounded-[var(--r-1)] px-3 py-2 text-[13px] ${phase === "failed" ? "bg-accent text-white" : phase === "saved" ? "bg-ink text-bg" : "bg-surface text-ink-2"}`} role="status" data-testid="capture-message">
            {message}
          </p>
        )}
        {phase === "choose" && (
          <div className="border-t border-line px-5 py-4" data-testid="capture-candidates">
            <div className="label mb-2">{t("capture.which")}</div>
            <ul className="grid gap-2 sm:grid-cols-2">
              {candidates.map((c, i) => (
                <li key={i}>
                  <button className="lift card flex w-full items-center gap-3 p-2 text-left" onClick={() => save(c)} data-testid="capture-save">
                    {c.coverUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.coverUrl} alt="" className="h-14 w-14 shrink-0 rounded object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="h-14 w-14 shrink-0 rounded" style={{ background: KIND_COLORS[c.kind], opacity: 0.25 }} />
                    )}
                    <div className="min-w-0">
                      <div className="kind" style={{ color: KIND_COLORS[c.kind] }}>
                        {kind(c.kind)} · {c.provider}
                        {c.year ? ` · ${c.year}` : ""}
                      </div>
                      <div className="truncate text-[14px] font-medium">{c.title}</div>
                      {c.subtitle && <div className="truncate text-[12px] text-ink-2">{c.subtitle}</div>}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
