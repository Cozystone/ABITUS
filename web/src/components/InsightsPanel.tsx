"use client";

import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";
import type { Hypothesis } from "@/lib/db/schema";

const STATUS_LABEL: Record<string, string> = { proposed: "awaiting your response", agreed: "you agreed", partially_agreed: "you partially agreed", rejected: "you disagreed", other_reason: "you like these for another reason" };

export function InsightsPanel({ initial, titles, ai }: { initial: Hypothesis[]; titles: Record<string, string>; ai: { text: { provider: string; model: string }; embeddings: { provider: string; model: string } } }) {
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
      setNote(r.note ?? `${r.created.length} new interpretation${r.created.length === 1 ? "" : "s"} from ${r.provider}${r.model ? ` (${r.model})` : ""}.`);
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

  return (
    <section data-testid="insights-panel">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="serif text-2xl">Interpretations</h2>
        <button className="btn btn-primary" onClick={generate} disabled={busy} data-testid="insights-generate">
          {busy ? "Thinking…" : "Generate interpretations"}
        </button>
        <span className="label">
          LLM: {ai.text.provider === "none" ? "not configured (rules only)" : `${ai.text.provider} · ${ai.text.model}`} · embeddings: {ai.embeddings.provider === "none" ? "none" : ai.embeddings.model}
        </span>
      </div>
      {note && (
        <p className="mt-2 text-sm text-ink-2" role="status" data-testid="insights-note">
          {note}
        </p>
      )}
      <ul className="mt-4 grid gap-3 md:grid-cols-2">
        {items.length === 0 && <li className="card p-4 text-sm text-ink-2">No interpretations yet. Every hypothesis must cite the items it is based on, so save a few things first.</li>}
        {items.map((h) => (
          <li key={h.id} className="card p-4" data-testid="hypothesis" data-status={h.status}>
            <div className="label flex flex-wrap gap-x-2">
              <span className={h.provider === "rules" ? "" : "text-accent"}>{h.provider === "rules" ? "rule-derived" : `AI · ${h.model ?? h.provider}`}</span>
              <span>· confidence {Math.round(h.confidence * 100)}%</span>
              <span>· {STATUS_LABEL[h.status]}</span>
            </div>
            <h3 className="serif mt-1 text-xl">{h.title}</h3>
            <p className="mt-1 text-sm leading-6">{h.statement}</p>
            <div className="mt-2 text-xs">
              <div className="label">Evidence</div>
              <ul className="mt-1 space-y-1">
                {h.evidence.map((ev, i) => (
                  <li key={i}>
                    {ev.entityIds.map((id) => (
                      <Link key={id} href={`/w/entity/${id}`} className="mr-1 rounded bg-paper px-1.5 py-0.5 hover:underline">
                        {titles[id] ?? id}
                      </Link>
                    ))}
                    <span className="text-ink-2">{ev.note}</span>
                  </li>
                ))}
              </ul>
              {h.counterexamples.length > 0 && (
                <>
                  <div className="label mt-2">Counterexamples</div>
                  <ul className="mt-1 space-y-1">
                    {h.counterexamples.map((ev, i) => (
                      <li key={i}>
                        {ev.entityIds.map((id) => (
                          <span key={id} className="mr-1 rounded bg-paper px-1.5 py-0.5">
                            {titles[id] ?? id}
                          </span>
                        ))}
                        <span className="text-ink-2">{ev.note}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            {h.userNote && <p className="mt-2 text-xs italic text-ink-2">Your note: {h.userNote}</p>}
            <div className="mt-3 flex flex-wrap gap-1.5">
              <button className={`btn ${h.status === "agreed" ? "btn-primary" : "btn-ghost"}`} onClick={() => feedback(h.id, "agreed")} data-testid="feedback-agree">
                I agree
              </button>
              <button className={`btn ${h.status === "partially_agreed" ? "btn-primary" : "btn-ghost"}`} onClick={() => feedback(h.id, "partially_agreed")}>
                Partly
              </button>
              <button className={`btn ${h.status === "rejected" ? "btn-primary" : "btn-ghost"}`} onClick={() => feedback(h.id, "rejected")}>
                I disagree
              </button>
              <button className={`btn ${h.status === "other_reason" ? "btn-primary" : "btn-ghost"}`} onClick={() => setOtherFor(otherFor === h.id ? null : h.id)}>
                Another reason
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
                <input className="input" placeholder="Why do you actually like these?" value={otherText} onChange={(e) => setOtherText(e.target.value)} />
                <button className="btn" type="submit">
                  Save
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
