"use client";

/**
 * The assistant sheet (⌘K / Ctrl+K / top-bar button). One field: drop in links, photos, names, lines or a question.
 * It files what it is given and shows what it did, with an undo; identification and covers follow in the background.
 * Nothing is asked up front and nothing has to be chosen.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useShell, useT } from "@/components/shell/ShellContext";
import { api, KIND_FIELDS } from "@/lib/client";
import type { Entity } from "@/lib/db/schema";

interface Turn {
  id: number;
  said: string;
  images?: number;
  state: "working" | "done" | "failed";
  saved: Entity[];
  already: Entity[];
  related: Entity[];
  answer: Entity[];
  intent: "save" | "ask";
  error?: string;
  undone?: boolean;
}

function Thumb({ e, onOpen }: { e: Entity; onOpen: () => void }) {
  const field = KIND_FIELDS[e.kind] ?? KIND_FIELDS.object;
  const text = e.kind === "text" || e.kind === "note" || e.kind === "experience";
  return (
    <button className="group flex w-[92px] flex-none flex-col text-left" onClick={onOpen} title={e.title} data-testid="assistant-item">
      {e.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={e.coverUrl} alt="" className="h-[92px] w-[92px] rounded-[var(--r-1)] bg-surface-2 object-cover" referrerPolicy="no-referrer" />
      ) : (
        <span className={`flex h-[92px] w-[92px] items-start overflow-hidden rounded-[var(--r-1)] p-2 text-[11px] font-semibold leading-[1.15] ${text ? "serif bg-surface font-normal" : "display"}`} style={text ? undefined : { background: field.bg, color: field.fg }}>
          <span style={{ display: "-webkit-box", WebkitLineClamp: 5, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{e.title}</span>
        </span>
      )}
      <span className="mt-1 truncate text-[11.5px] leading-4 text-ink-2 group-hover:text-ink">{e.title}</span>
    </button>
  );
}

export function CaptureModal() {
  const { closeCapture, capturePreset, bump, openPanel } = useShell();
  const { t, locale } = useT();
  const ko = locale === "ko";
  const router = useRouter();
  const [value, setValue] = useState(capturePreset);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  const busy = turns.some((x) => x.state === "working");

  useEffect(() => {
    inputRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") closeCapture();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeCapture]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [turns]);

  const patch = (id: number, p: Partial<Turn>) => setTurns((prev) => prev.map((x) => (x.id === id ? { ...x, ...p } : x)));

  async function send(text: string, files: File[] = []) {
    const said = text.trim();
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!said && !images.length) return;
    const id = ++seq.current;
    setTurns((prev) => [...prev, { id, said, images: images.length, state: "working", saved: [], already: [], related: [], answer: [], intent: "save" }]);
    setValue("");
    try {
      const saved: Entity[] = [];
      for (const f of images) {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("placeOnCanvas", "false");
        const r = await api<{ entity: Entity }>("/api/capture/upload", { method: "POST", body: fd });
        saved.push(r.entity);
      }
      let reply: Pick<Turn, "saved" | "already" | "related" | "answer" | "intent"> = { saved: [], already: [], related: [], answer: [], intent: "save" };
      if (said) reply = await api<typeof reply>("/api/assistant", { method: "POST", json: { message: said } });
      patch(id, { ...reply, saved: [...saved, ...reply.saved], state: "done" });
      if (saved.length || reply.saved.length) {
        bump();
        router.refresh();
      }
    } catch (e) {
      patch(id, { state: "failed", error: (e as Error).message });
    }
  }

  async function undo(turn: Turn) {
    patch(turn.id, { undone: true });
    await Promise.all(turn.saved.map((e) => api(`/api/entities/${e.id}`, { method: "DELETE" }).catch(() => null)));
    bump();
    router.refresh();
  }

  const open = (id: string) => {
    openPanel(id);
    closeCapture();
  };

  const line = (x: Turn): string => {
    if (x.state === "working") return ko ? "정리하는 중…" : "Filing…";
    if (x.state === "failed") return `${t("capture.failed")}: ${x.error ?? ""}`;
    if (x.undone) return ko ? "되돌렸어요" : "Undone";
    if (x.intent === "ask") return x.answer.length ? (ko ? `${x.answer.length}개 찾았어요` : `Found ${x.answer.length}`) : ko ? "아직 없어요" : "Nothing yet";
    const n = x.saved.length;
    if (n && x.already.length) return ko ? `${n}개 담았어요, ${x.already.length}개는 이미 있어요` : `Saved ${n}, ${x.already.length} already here`;
    if (n) return ko ? `${n}개 담았어요` : `Saved ${n}`;
    if (x.already.length) return ko ? "이미 있어요" : "Already here";
    return ko ? "담을 게 없었어요" : "Nothing to save";
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/25 p-3 pt-[10vh] backdrop-blur-[3px]" onMouseDown={(e) => e.target === e.currentTarget && closeCapture()} role="presentation">
      <div
        className={`fade-up flex max-h-[78vh] w-full max-w-[640px] flex-col overflow-hidden rounded-[var(--r-3)] bg-sheet shadow-[var(--shadow-2)] ring-1 ${dragging ? "ring-accent" : "ring-black/5"}`}
        role="dialog"
        aria-modal="true"
        aria-label={t("capture.title")}
        data-testid="capture-modal"
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void send(value, Array.from(e.dataTransfer.files));
        }}
      >
        {turns.length > 0 && (
          <div className="min-h-0 flex-1 space-y-5 overflow-auto px-5 pb-2 pt-5 scrollbar-thin" data-testid="assistant-thread">
            {turns.map((x, i) => (
              <div key={x.id}>
                <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-[18px] bg-surface px-3.5 py-2 text-[14.5px] leading-[1.45]">
                  {x.said || (ko ? `사진 ${x.images}장` : `${x.images} photo${x.images === 1 ? "" : "s"}`)}
                </p>
                <div className="mt-2.5">
                  <p className={`text-[14.5px] font-medium ${x.state === "failed" ? "text-accent" : ""}`} role="status" data-testid={i === turns.length - 1 ? "capture-message" : undefined}>
                    {line(x)}
                    {x.state === "done" && !x.undone && x.saved.length > 0 && (
                      <button className="ml-2 text-[13px] font-normal text-ink-3 underline-offset-4 hover:text-ink hover:underline" onClick={() => undo(x)} data-testid="assistant-undo">
                        {ko ? "되돌리기" : "Undo"}
                      </button>
                    )}
                    {x.intent === "ask" && x.answer.length > 0 && (
                      <Link className="ml-2 text-[13px] font-normal text-ink-3 underline-offset-4 hover:text-ink hover:underline" href={`/w/search?q=${encodeURIComponent(x.said.replace(/[?？]\s*$/, ""))}`} onClick={closeCapture}>
                        {ko ? "전체 보기" : "See all"}
                      </Link>
                    )}
                  </p>
                  {!x.undone && [...x.saved, ...x.already, ...x.answer].length > 0 && (
                    <div className="mt-2.5 flex gap-2.5 overflow-x-auto pb-1 scrollbar-thin">
                      {[...x.saved, ...x.already, ...x.answer].map((e) => (
                        <Thumb key={e.id} e={e} onOpen={() => open(e.id)} />
                      ))}
                    </div>
                  )}
                  {!x.undone && x.related.length > 0 && (
                    <div className="mt-3 flex gap-2.5 overflow-x-auto border-t border-line pt-3 scrollbar-thin" data-testid="assistant-related">
                      {x.related.map((e) => (
                        <Thumb key={e.id} e={e} onOpen={() => open(e.id)} />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            <div ref={endRef} />
          </div>
        )}
        <form
          className={`flex items-end gap-2 px-3 py-3 ${turns.length ? "border-t border-line" : ""}`}
          onSubmit={(e) => {
            e.preventDefault();
            void send(value);
          }}
        >
          <button type="button" className="flex h-10 w-10 flex-none items-center justify-center rounded-full text-[22px] leading-none text-ink-2 hover:bg-surface hover:text-ink" onClick={() => fileRef.current?.click()} aria-label={ko ? "사진 추가" : "Add photos"}>
            +
          </button>
          <textarea
            ref={inputRef}
            rows={1}
            className="max-h-40 min-h-10 flex-1 resize-none bg-transparent py-2 text-[17px] leading-6 outline-none placeholder:text-ink-3"
            placeholder={t("capture.placeholder")}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(160, e.target.scrollHeight)}px`;
            }}
            onPaste={(e) => {
              const files = Array.from(e.clipboardData.files ?? []);
              if (files.length) {
                e.preventDefault();
                void send(value, files);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send(value);
              }
            }}
            data-testid="capture-input"
            aria-label={t("capture.title")}
          />
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => e.target.files && void send(value, Array.from(e.target.files))} data-testid="capture-file" />
          <button className="btn btn-accent h-10 min-h-0 flex-none px-4" type="submit" disabled={!value.trim() || busy} data-testid="capture-submit">
            {t("capture.submit")}
          </button>
        </form>
      </div>
    </div>
  );
}
