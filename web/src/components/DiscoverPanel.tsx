"use client";
import { useT } from "@/components/shell/ShellContext";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, KIND_COLORS } from "@/lib/client";
import { KIND_LABEL } from "@/lib/capture/classify";
import type { EntityCandidate } from "@/lib/providers/types";

type Mode = "adjacent" | "cross_domain" | "serendipity";
interface Item {
  id: string;
  mode: Mode;
  candidate: EntityCandidate;
  reason: string;
  evidence: { entityIds: string[]; detail: string };
  provider: string;
}

const MODES: { id: Mode; label: string; blurb: string; ko: string; koBlurb: string }[] = [
  { id: "adjacent", label: "Adjacent", blurb: "Close to what you keep, found by following world facts (same maker, genre, movement).", ko: "가까운 것", koBlurb: "내가 모은 것 바로 옆. 같은 사람, 장르, 사조 같은 사실을 따라가요." },
  { id: "cross_domain", label: "Cross-domain", blurb: "A quality shared by two kinds of things in your archive, followed into a third kind.", ko: "분야를 넘어", koBlurb: "서로 다른 종류의 두 가지가 공유하는 성질을 따라 세 번째 종류로." },
  { id: "serendipity", label: "Serendipity", blurb: "Something outside your usual range, chosen from the kinds you have fewest of.", ko: "뜻밖의 것", koBlurb: "평소 범위 바깥. 내가 가장 적게 가진 종류에서 골라요." },
];

export function DiscoverPanel({ titles, initialItems = [] }: { titles: Record<string, string>; initialItems?: Item[] }) {
  const router = useRouter();
  const { locale } = useT();
  const ko = locale === "ko";
  const [mix, setMix] = useState(35); // 0 = all adjacent, 100 = all serendipity
  const [items, setItems] = useState<Item[]>(initialItems);
  const [ranOnce, setRanOnce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);

  const weights = (() => {
    const s = mix / 100;
    return { adjacent: Math.max(0, 1 - s * 1.6), cross_domain: 1 - Math.abs(s - 0.5) * 2, serendipity: Math.max(0, s * 1.6 - 0.6) };
  })();

  async function run(single?: Mode) {
    setBusy(true);
    setNotes([]);
    const modes: Mode[] = single ? [single] : (Object.entries(weights) as [Mode, number][]).filter(([, w]) => w > 0.15).map(([m]) => m);
    const out: Item[] = [];
    const ns: string[] = [];
    for (const mode of modes) {
      try {
        const r = await api<{ items: Item[]; note?: string }>("/api/discover", { method: "POST", json: { mode, seed: Date.now() + Math.floor(Math.random() * 1e6) } });
        out.push(...r.items);
        if (r.note) ns.push(`${mode}: ${r.note}`);
      } catch (e) {
        ns.push(`${mode}: ${(e as Error).message}`);
      }
    }
    setItems(out);
    setNotes(ns);
    setRanOnce(true);
    setBusy(false);
  }

  async function respond(id: string, action: "save" | "dismiss" | "tried") {
    const r = await api<{ ok: true; entityId: string | null }>("/api/discover?action=respond", { method: "POST", json: { id, action } });
    setItems((prev) => prev.filter((i) => i.id !== id));
    if (action === "save" && r.entityId) router.refresh();
  }

  return (
    <div data-testid="discover-panel">
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex flex-1 items-center gap-3 text-xs">
            <span className="label">{ko ? "가까운 것" : "Adjacent"}</span>
            <input type="range" min={0} max={100} value={mix} onChange={(e) => setMix(Number(e.target.value))} className="flex-1 accent-[var(--accent)]" aria-label="Discovery mix" />
            <span className="label">{ko ? "뜻밖의 것" : "Serendipity"}</span>
          </label>
          <button className="btn btn-primary" onClick={() => run()} disabled={busy} data-testid="discover-run">
            {busy ? (ko ? "찾는 중…" : "Searching providers…") : ko ? "발견하기" : "Discover"}
          </button>
        </div>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          {MODES.map((m) => (
            <button key={m.id} className="rounded border border-line bg-paper p-3 text-left hover:border-ink" onClick={() => run(m.id)} disabled={busy} data-testid={`discover-mode-${m.id}`}>
              <div className="flex items-center justify-between">
                <span className="t-h">{ko ? m.ko : m.label}</span>
                <span className="font-mono text-[10px] text-ink-3">{Math.round(weights[m.id] * 100)}%</span>
              </div>
              <p className="mt-1 text-xs text-ink-2">{ko ? m.koBlurb : m.blurb}</p>
            </button>
          ))}
        </div>
      </div>
      {notes.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-ink-2" role="status">
          {notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
      {items.length > 0 && !ranOnce && <p className="label mt-5">{ko ? "기다리는 것" : "Waiting for you"}</p>}
      {items.length === 0 && !busy && (
        <div className="mt-8 rounded-[var(--r-2)] border border-dashed border-line p-6 text-center">
          <p className="t-h">{ko ? "아직 제안이 없어요." : "Nothing suggested yet."}</p>
          <p className="t-small mt-1 text-ink-2">{ko ? "위에서 하나를 골라보세요. 모든 제안은 내 것 중 무엇에서 출발했는지, 어디서 찾았는지 말해줘요." : "Pick a mode above. Every suggestion will say which of your things it starts from and where it was found."}</p>
        </div>
      )}
      <ul className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {items.map((it) => (
          <li key={it.id} className="card flex flex-col p-3" data-testid="discover-item">
            <div className="flex gap-3">
              {it.candidate.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={it.candidate.coverUrl} alt="" className="h-20 w-20 flex-none rounded object-cover" referrerPolicy="no-referrer" />
              ) : (
                <div className="h-20 w-20 flex-none rounded" style={{ background: KIND_COLORS[it.candidate.kind], opacity: 0.25 }} />
              )}
              <div className="min-w-0">
                <div className="kind" style={{ color: KIND_COLORS[it.candidate.kind] }}>
                  {KIND_LABEL[it.candidate.kind]} · {it.mode.replace("_", " ")} · via {it.provider}
                </div>
                <div className="t-h leading-tight">{it.candidate.title}</div>
                {it.candidate.subtitle && <div className="truncate text-xs text-ink-2">{it.candidate.subtitle}</div>}
              </div>
            </div>
            <p className="mt-2 text-sm leading-5">{it.reason}</p>
            <p className="mt-1 text-xs text-ink-2">
              Because of: {it.evidence.entityIds.map((id) => titles[id] ?? id).filter(Boolean).join(", ") || it.evidence.detail}
              {it.evidence.entityIds.length ? ` (${it.evidence.detail})` : ""}
            </p>
            {it.candidate.providerUrl && (
              <a className="mt-1 text-xs underline" href={it.candidate.providerUrl} target="_blank" rel="noreferrer noopener">
                Source: {it.candidate.providerUrl.replace(/^https?:\/\//, "").slice(0, 50)}
              </a>
            )}
            <div className="mt-auto flex gap-1.5 pt-3">
              <button className="btn btn-primary" onClick={() => respond(it.id, "save")} data-testid="discover-save">{ko ? "담기" : "Save"}</button>
              <button className="btn btn-ghost" onClick={() => respond(it.id, "tried")}>
                I tried it
              </button>
              <button className="btn btn-ghost" onClick={() => respond(it.id, "dismiss")}>
                Not for me
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
