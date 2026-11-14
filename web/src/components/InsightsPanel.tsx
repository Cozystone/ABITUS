"use client";

/**
 * Interpretations — hypotheses about what the user's things have in common. Each one names its source (a rule or a
 * model), cites the items it rests on, and waits for the user's answer. Laid out as entries, not as verdict cards.
 */
import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";
import { useT } from "@/components/shell/ShellContext";
import type { Hypothesis } from "@/lib/db/schema";

const STATUS: Record<string, { en: string; ko: string }> = {
  proposed: { en: "awaiting your response", ko: "답을 기다리는 중" },
  agreed: { en: "you agreed", ko: "동의함" },
  partially_agreed: { en: "you partially agreed", ko: "일부 동의함" },
  rejected: { en: "you disagreed", ko: "동의하지 않음" },
  other_reason: { en: "you gave another reason", ko: "다른 이유를 적음" },
};

export function InsightsPanel({ initial, titles, ai }: { initial: Hypothesis[]; titles: Record<string, string>; ai: { text: { provider: string; model: string }; embeddings: { provider: string; model: string } } }) {
  const { locale } = useT();
  const ko = locale === "ko";
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [otherFor, setOtherFor] = useState<string | null>(null);
  const [otherText, setOtherText] = useState("");

  async function generate() {
    setBusy(true);
    setNote(null);
    try {
      const r = await api<{ created: Hypothesis[]; provider: string; model: string | null; note?: string }>("/api/insights", { method: "POST" });
      setItems((prev) => [...r.created, ...prev]);
      const from = `${r.provider}${r.model ? ` (${r.model})` : ""}`;
      setNote(r.note ?? (ko ? `${from}에서 새 해석 ${r.created.length}개` : `${r.created.length} new interpretation${r.created.length === 1 ? "" : "s"} from ${from}.`));
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function feedback(id: string, status: "agreed" | "partially_agreed" | "rejected" | "other_reason", userNote?: string) {
    const r = await api<{ hypothesis: Hypothesis }>(`/api/insights/${id}`, { method: "PATCH", json: { status, userNote } });
    setItems((prev) => prev.map((h) => (h.id === id ? r.hypothesis : h)));
    setOtherFor(null);
    setOtherText("");
  }

  const engine = ai.text.provider === "none" ? (ko ? "언어 모델 없음, 규칙만 사용" : "no language model, rules only") : `${ai.text.provider} ${ai.text.model}`;

  return (
    <section className="border-t border-ink pt-4" data-testid="insights-panel">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="t-title">{ko ? "해석" : "Interpretations"}</h2>
        <button className="btn btn-primary" onClick={generate} disabled={busy} data-testid="insights-generate">
          {busy ? (ko ? "읽는 중…" : "Thinking…") : ko ? "해석 만들기" : "Generate interpretations"}
        </button>
        <span className="label">
          {engine}
          {ai.embeddings.provider !== "none" ? `, ${ai.embeddings.model}` : ""}
        </span>
      </div>
      {note && (
        <p className="t-small mt-2 text-ink-2" role="status" data-testid="insights-note">
          {note}
        </p>
      )}
      {items.length === 0 && <p className="t-body mt-4 text-ink-3">{ko ? "아직 없어요" : "Nothing yet"}</p>}
      <ul className="mt-2 grid gap-x-10 md:grid-cols-2">
        {items.map((h) => (
          <li key={h.id} className="border-b border-line py-5" data-testid="hypothesis" data-status={h.status}>
            <p className="label">
              <span className={h.provider === "rules" ? "" : "text-accent"}>{h.provider === "rules" ? (ko ? "규칙에서 나온 해석" : "rule-derived") : `AI, ${h.model ?? h.provider}`}</span>
              {", "}
              {ko ? `확신 ${Math.round(h.confidence * 100)}%` : `confidence ${Math.round(h.confidence * 100)}%`}
              {", "}
              {STATUS[h.status]?.[ko ? "ko" : "en"] ?? h.status}
            </p>
            <h3 className="mt-1 text-[21px] font-semibold leading-7 tracking-[-0.015em]">{h.title}</h3>
            <p className="t-body mt-1.5 text-ink-2">{h.statement}</p>
            <ul className="mt-3 space-y-1.5">
              {h.evidence.map((ev, i) => (
                <li key={i} className="t-small">
                  {ev.entityIds.map((id) => (
                    <Link key={id} href={`/w/entity/${id}`} className="mr-1.5 inline-block rounded-full bg-surface px-2 py-0.5 font-medium hover:bg-surface-2">
                      {titles[id] ?? id}
                    </Link>
                  ))}
                  <span className="text-ink-2">{ev.note}</span>
                </li>
              ))}
            </ul>
            {h.counterexamples.length > 0 && (
              <>
                <p className="label mt-3">{ko ? "반례" : "Counterexamples"}</p>
                <ul className="mt-1 space-y-1.5">
                  {h.counterexamples.map((ev, i) => (
                    <li key={i} className="t-small">
                      {ev.entityIds.map((id) => (
                        <span key={id} className="mr-1.5 inline-block rounded-full bg-surface px-2 py-0.5">
                          {titles[id] ?? id}
                        </span>
                      ))}
                      <span className="text-ink-2">{ev.note}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {h.userNote && (
              <p className="serif mt-3 text-[15px] italic text-ink-2">
                {ko ? "내 메모" : "Your note"}: {h.userNote}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-1.5">
              <button className="chip" aria-pressed={h.status === "agreed"} onClick={() => feedback(h.id, "agreed")} data-testid="feedback-agree">
                {ko ? "맞아요" : "I agree"}
              </button>
              <button className="chip" aria-pressed={h.status === "partially_agreed"} onClick={() => feedback(h.id, "partially_agreed")}>
                {ko ? "조금은요" : "Partly"}
              </button>
              <button className="chip" aria-pressed={h.status === "rejected"} onClick={() => feedback(h.id, "rejected")}>
                {ko ? "아니에요" : "I disagree"}
              </button>
              <button className="chip" aria-pressed={h.status === "other_reason"} onClick={() => setOtherFor(otherFor === h.id ? null : h.id)}>
                {ko ? "다른 이유예요" : "Another reason"}
              </button>
            </div>
            {otherFor === h.id && (
              <form
                className="mt-2 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  feedback(h.id, "other_reason", otherText);
                }}
              >
                <input className="input" placeholder={ko ? "실제로는 왜 좋아하나요?" : "Why do you actually like these?"} value={otherText} onChange={(e) => setOtherText(e.target.value)} />
                <button className="btn" type="submit">
                  {ko ? "남기기" : "Save"}
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
