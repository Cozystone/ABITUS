"use client";

/**
 * Discover — things from outside the archive, found by following the person's own world outward (lib/services/
 * discover.ts). One action; one control: how much of the unseen side to let in (a ceiling, can be zero).
 */
import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/shell/ShellContext";
import { api, KIND_FIELDS } from "@/lib/client";
import type { EntityCandidate } from "@/lib/providers/types";

interface Item {
  id: string;
  candidate: EntityCandidate;
  role?: "mirror" | "unseen";
}

const STORE = "abitus.unseen";
const noSubscribe = () => () => {};
function readStored(): number {
  try {
    const raw = localStorage.getItem(STORE);
    const v = Number(raw);
    return raw !== null && v >= 0 && v <= 40 ? v : 20;
  } catch {
    return 20;
  }
}

export function DiscoverPanel({ initialItems = [] }: { initialItems?: Item[] }) {
  const router = useRouter();
  const { locale, t } = useT();
  const ko = locale === "ko";
  // percent, 0..40; remembered on this device
  const stored = useSyncExternalStore(noSubscribe, readStored, () => 20);
  const [picked, setPicked] = useState<number | null>(null);
  const unseen = picked ?? stored;
  const [items, setItems] = useState<Item[]>(initialItems);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  function changeUnseen(v: number) {
    setPicked(v);
    try {
      localStorage.setItem(STORE, String(v));
    } catch {}
  }

  async function run() {
    setBusy(true);
    setNote(null);
    try {
      const r = await api<{ items: Item[]; note?: "empty" | "thin" | "providers" }>("/api/discover", { method: "POST", json: { unseenShare: unseen / 100 } });
      setItems(r.items);
      if (r.note === "providers") setNote(ko ? "지금은 닿지 않아요." : "Can't reach the sources right now.");
      else if (!r.items.length) setNote(ko ? "아직 없어요." : "Nothing yet.");
    } catch {
      setNote(t("common.error"));
    }
    setBusy(false);
  }

  async function respond(id: string, action: "save" | "dismiss" | "tried") {
    setBusy(true);
    try {
      const r = await api<{ ok: true; entityId: string | null }>("/api/discover?action=respond", { method: "POST", json: { id, action } });
      setItems((prev) => prev.filter((i) => i.id !== id));
      if (action === "save" && r.entityId) {
        setNote(ko ? "담았어요." : "Saved.");
        router.refresh();
      }
    } catch {
      setNote(t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="discover-panel">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <button className="btn btn-primary" onClick={run} disabled={busy} data-testid="discover-run">
          {busy ? (ko ? "찾는 중…" : "Looking…") : ko ? "발견하기" : "Discover"}
        </button>
        <label className="flex items-center gap-3 text-[14px] text-ink-2">
          <span>{ko ? "보지 못한 면" : "Unseen side"}</span>
          <input type="range" min={0} max={40} step={10} value={unseen} onChange={(e) => changeUnseen(Number(e.target.value))} className="w-36 accent-[var(--accent)]" aria-label={ko ? "보지 못한 면" : "Unseen side"} aria-valuetext={`${unseen}%`} data-testid="discover-unseen" />
        </label>
      </div>
      {note && (
        <p className="t-small mt-4 text-ink-2" role="status" data-testid="discover-note">
          {note}
        </p>
      )}
      <ul className="mt-8 columns-2 gap-4 md:columns-3 lg:columns-4">
        {items.map((it) => {
          const c = it.candidate;
          const field = KIND_FIELDS[c.kind] ?? KIND_FIELDS.object;
          return (
            <li className="mb-7 inline-block w-full break-inside-avoid align-top" key={it.id} data-testid="discover-item" data-role={it.role}>
              {c.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.coverUrl} alt="" className={`w-full rounded-[var(--r-2)] object-cover ${c.kind === "video" ? "aspect-video" : c.kind === "music" || c.kind === "album" ? "aspect-square" : "h-auto"}`} loading="lazy" referrerPolicy="no-referrer" />
              ) : c.kind === "text" ? null : (
                <div className="flex aspect-square w-full items-start overflow-hidden rounded-[var(--r-2)] p-4" style={{ background: field.bg, color: field.fg }}>
                  <span className="display font-bold" style={{ fontSize: 22, lineHeight: 1.08, display: "-webkit-box", WebkitLineClamp: 5, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                    {c.title}
                  </span>
                </div>
              )}
              {(c.coverUrl || c.kind === "text") && <div className={c.kind === "text" ? "serif mt-3 text-lg leading-snug" : "mt-2 line-clamp-2 text-sm font-semibold"}>{c.title}</div>}
              {c.kind === "text" && c.description && <p className="serif mt-2 line-clamp-5 text-sm leading-relaxed">{c.description}</p>}
              {c.providerUrl && /^https?:\/\//.test(c.providerUrl) && <a className="t-small text-ink-3 hover:underline" href={c.providerUrl} target="_blank" rel="noreferrer">{String(c.attributes.credit || c.provider)}</a>}
              {(c.subtitle || c.year) && <div className="t-small truncate text-ink-2">{[c.subtitle, c.year].filter(Boolean).join(", ")}</div>}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <button className="chip" disabled={busy} onClick={() => respond(it.id, "save")} data-testid="discover-save">
                  {ko ? "담기" : "Keep"}
                </button>
                <button className="chip" disabled={busy} onClick={() => respond(it.id, "dismiss")} data-testid="discover-dismiss">
                  {t("daily.skip")}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
