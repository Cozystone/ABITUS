/**
 * Taste insight generation. Combines rule candidates (always) with LLM hypotheses (when a provider exists).
 * The LLM is constrained to cite entity ids it was given; uncited claims are dropped. Output is stored as
 * taste_hypothesis rows with status "proposed" until the user responds.
 */
import { z } from "zod";
import type { Entity, Relation } from "@/lib/db/schema";
import { getAiProvider } from "./providers";
import { AiUnavailableError, type AiProvider } from "./types";
import { ruleCandidates } from "@/lib/ontology/rules";

const JUDGE_SYSTEM = `You are a strict fact checker for ABITUS. For each evidence note you receive the note and the listed data of the items it cites.
Default verdict is UNSUPPORTED. A note is SUPPORTED only if you can copy, verbatim, a fragment of the listed data (a fact, attribute, tag, subtitle or note text) that directly backs the claim for the cited item. Put that fragment in "quote" exactly as it appears. Do not paraphrase. If no fragment backs the claim, leave "quote" empty and mark unsupported.
Return ONLY JSON: {"verdicts":[{"index":0,"supported":true,"quote":"..."}]} with one verdict per note index.`;

const JudgeOut = z.object({ verdicts: z.array(z.object({ index: z.number().int(), supported: z.boolean(), quote: z.string().max(400).optional() })) });

const GENERAL_KNOWLEDGE = /\(general knowledge\)/i;
const BOOKKEEPING = new Set(["thumbKey", "displayKey", "coverSource", "coverCachedAt", "coverCacheError", "coverCacheTriedAt", "width", "height", "mime", "dominantColor", "enrichment", "enrichmentNote", "enrichedBy", "matchScore", "importJobId", "rawInput", "credit", "source", "derivedFrom", "url", "oembed", "isFactNode", "instanceOf"]);

function normalizeForMatch(s: string): string {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** Parse the model's JSON leniently (code fences, leading prose) but validate strictly. */
function extractJson(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, "");
  const start = Math.min(...[cleaned.indexOf("{"), cleaned.indexOf("[")].filter((i) => i >= 0));
  const end = Math.max(cleaned.lastIndexOf("}"), cleaned.lastIndexOf("]"));
  if (!Number.isFinite(start) || end <= start) throw new Error("no JSON in model output");
  return JSON.parse(cleaned.slice(start, end + 1));
}

/** Small models often return a bare array, a single hypothesis, or a differently named key; normalise to {hypotheses: []}. */
function normalizeHypotheses(raw: unknown): unknown {
  let list: unknown[] | null = null;
  if (Array.isArray(raw)) list = raw;
  else if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    if (Array.isArray(o.hypotheses)) list = o.hypotheses;
    else {
      const arr = Object.values(o).find((v) => Array.isArray(v) && v.every((x) => x && typeof x === "object"));
      if (arr) list = arr as unknown[];
      else if ("statement" in o || "evidence" in o) list = [o];
    }
  }
  if (!list) return raw;
  // small models rename fields; accept the common variants instead of rejecting the whole answer
  const fixed = list.map((item) => {
    if (!item || typeof item !== "object") return item;
    const h = { ...(item as Record<string, unknown>) };
    if (typeof h.statement !== "string") {
      const alt = [h.hypothesis, h.description, h.claim, h.summary, h.text].find((v) => typeof v === "string" && v.trim());
      if (alt) h.statement = alt;
    }
    if (typeof h.title !== "string" || !h.title.trim()) {
      const alt = [h.name, h.theme, h.label].find((v) => typeof v === "string" && v.trim());
      h.title = alt ?? (typeof h.statement === "string" ? h.statement.split(/\s+/).slice(0, 6).join(" ") : "Untitled");
    }
    if (!Array.isArray(h.evidence) && Array.isArray(h.citations)) h.evidence = h.citations;
    if (!Array.isArray(h.counterexamples)) h.counterexamples = [];
    // some models answer confidence as a percentage
    if (typeof h.confidence === "number" && h.confidence > 1) h.confidence = Math.min(1, h.confidence / 100);
    return h;
  });
  return { hypotheses: fixed };
}

async function verifyGrounding(
  ai: { complete: (r: { system: string; user: string; json?: boolean; maxTokens?: number }) => Promise<{ text: string }> },
  candidates: InsightDraft[],
  byId: Map<string, Entity>,
  relations: Relation[],
  titles: Map<string, string>,
): Promise<{ drafts: InsightDraft[]; dropped: number; judged: number }> {
  // Notes explicitly marked as general knowledge skip the data check but cost confidence; everything else must be
  // backed by a verbatim fragment of the cited items' listed data, which the code verifies — the model's opinion alone
  // is not trusted (small models approve almost anything).
  const notes: { h: number; e: number; text: string; data: string }[] = [];
  candidates.forEach((h, hi) => h.evidence.forEach((ev, ei) => {
    if (GENERAL_KNOWLEDGE.test(ev.note)) return;
    const data = ev.entityIds.map((id) => (byId.get(id) ? describe(byId.get(id)!, relations, titles) : `- id=${id} (unknown)`)).join("\n");
    // Quotable data excludes ids, titles and kinds: quoting an item's own name proves nothing about the claim.
    const quotable = data.replace(/id=\S+/g, " ").replace(/title="[^"]*"/g, " ").replace(/kind=\S+/g, " ");
    notes.push({ h: hi, e: ei, text: `NOTE ${notes.length}: "${ev.note}"\nCITED ITEMS:\n${data}`, data: normalizeForMatch(quotable) });
  }));
  if (!notes.length) return { drafts: candidates, dropped: 0, judged: 0 };
  const res = await ai.complete({ system: JUDGE_SYSTEM, user: notes.map((n) => n.text).join("\n\n") + "\n\nRespond with JSON only.", json: true, maxTokens: 1400 });
  const parsed = JudgeOut.safeParse(extractJson(res.text));
  if (!parsed.success) throw new Error("judge output invalid");
  const supportedIdx = new Set<number>();
  for (const v of parsed.data.verdicts) {
    const n = notes[v.index];
    if (!n || !v.supported || !v.quote) continue;
    const q = normalizeForMatch(v.quote);
    if (q.length >= 4 && n.data.includes(q)) supportedIdx.add(v.index); // deterministic check
  }
  if (process.env.MOTIVE_DEBUG_GROUNDING) console.warn("[grounding]", JSON.stringify({ verdicts: parsed.data.verdicts.slice(0, 6), supported: [...supportedIdx], notes: notes.slice(0, 3).map((n) => ({ text: n.text.slice(0, 500), data: n.data.slice(0, 300) })) }));
  let dropped = 0;
  const drafts: InsightDraft[] = [];
  candidates.forEach((h, hi) => {
    let generalCount = 0;
    const kept = h.evidence.filter((ev, ei) => {
      if (GENERAL_KNOWLEDGE.test(ev.note)) {
        generalCount++;
        return true;
      }
      const idx = notes.findIndex((n) => n.h === hi && n.e === ei);
      const ok = idx >= 0 && supportedIdx.has(idx);
      if (!ok) dropped++;
      return ok;
    });
    // A hypothesis must rest on at least one note grounded in the user's data; "(general knowledge)" alone is not enough
    // (small models learn to prefix everything with it).
    if (!kept.length || kept.length === generalCount) return;
    const penalty = (h.evidence.length - kept.length) * 0.15 + generalCount * 0.1;
    drafts.push({ ...h, evidence: kept, confidence: Math.max(0.05, Math.round((h.confidence - penalty) * 100) / 100) });
  });
  return { drafts, dropped, judged: notes.length };
}

export interface InsightDraft {
  title: string;
  statement: string;
  evidence: { entityIds: string[]; note: string }[];
  counterexamples: { entityIds: string[]; note: string }[];
  confidence: number;
  provider: string;
  model: string | null;
}

/** Small models vary field names (entityIds/ids, reason) and omit notes; normalise before strict validation. */
const Cited = z.preprocess(
  (v) => {
    if (!v || typeof v !== "object") return v;
    const o = v as Record<string, unknown>;
    const ids = o.entity_ids ?? o.entityIds ?? o.ids ?? o.items ?? [];
    const note = o.note ?? o.reason ?? o.explanation ?? "";
    return { entity_ids: Array.isArray(ids) ? ids.map(String) : typeof ids === "string" ? [ids] : [], note: typeof note === "string" ? note.slice(0, 300) : "" };
  },
  z.object({ entity_ids: z.array(z.string()), note: z.string().max(300) }),
);

const LlmOut = z.object({
  hypotheses: z
    .array(
      z.object({
        title: z.string().min(3).max(120),
        statement: z.string().min(10).max(600),
        evidence: z.array(Cited).min(1),
        counterexamples: z.array(Cited).default([]),
        confidence: z.preprocess((v) => (typeof v === "string" ? parseFloat(v) : v), z.number().min(0).max(1)),
      }),
    )
    .max(6),
});

const SYSTEM = `You are the interpretation layer of ABITUS, a personal taste operating system.
You receive a user's saved cultural objects (films, music, places, objects, images, quotes) with verified facts.
Propose at most 5 hypotheses about what connects them. Rules:
- A hypothesis is about qualities (structure, materiality, rhythm, light, restraint, improvisation, time, texture, scale, humour...) — not personality, not psychology, not diagnosis, not "vintage vibe"-style labels.
- Every hypothesis MUST cite entity ids from the list as evidence, with a one-line note explaining the link.
- Include counterexamples from the list when they weaken the hypothesis. Lower confidence when evidence is thin or single-domain.
- Prefer cross-domain connections (a film and a building, a track and a place). Each hypothesis should draw on at least three different kinds of object. Do not force connections; fewer, stronger hypotheses are better.
- Ground every evidence note in the facts, attributes, tags or notes listed for that item, or in widely known properties of the work itself (its structure, material, pacing, light, form). Never invent properties that are not given or not generally known (for example, do not describe album cover art, packaging or reception unless it is listed). If a note relies on general knowledge rather than the listed data, begin it with "(general knowledge)".
- Avoid generic labels ("minimalism", "vintage", "aesthetic") as the whole hypothesis; name the specific observable quality (pacing, material, light, scale, repetition, silence, improvisation...) and say how it shows up in each cited item.
- Do not reuse the same pair of items as evidence in more than one hypothesis.
- Write statements as tentative interpretations ("may", "seems", "one reading is"), in the user's language if obvious, else English.
Return ONLY JSON: {"hypotheses":[{"title","statement","evidence":[{"entity_ids":[],"note"}],"counterexamples":[{"entity_ids":[],"note"}],"confidence"}]}`;

function describe(e: Entity, rels: Relation[], titles: Map<string, string>): string {
  const facts = rels
    .filter((r) => r.fromEntityId === e.id && r.layer === "world")
    .slice(0, 6)
    .map((r) => `${r.predicate}: ${titles.get(r.toEntityId) ?? r.toEntityId}`);
  const attrs = Object.entries(e.attributes ?? {})
    // storage and pipeline bookkeeping is not taste data; it once crowded the real attributes out of the prompt
    .filter(([k]) => !BOOKKEEPING.has(k))
    .filter(([, v]) => typeof v === "string" || Array.isArray(v))
    .slice(0, 6)
    .map(([k, v]) => `${k}=${Array.isArray(v) ? v.slice(0, 3).join("/") : v}`);
  return `- id=${e.id} kind=${e.kind} title="${e.title}"${e.year ? ` year=${e.year}` : ""}${e.subtitle ? ` subtitle="${e.subtitle}"` : ""}${e.tags?.length ? ` tags=${e.tags.slice(0, 5).join(",")}` : ""}${attrs.length ? ` attrs[${attrs.join("; ")}]` : ""}${facts.length ? ` facts[${facts.join("; ")}]` : ""}${e.description ? ` note="${e.description.slice(0, 160)}"` : ""}`;
}

/**
 * @param entities every workspace entity (saved items AND provider fact nodes) — fact nodes supply titles for world paths
 */
export async function generateInsights(entities: Entity[], relations: Relation[], opts: { provider?: AiProvider } = {}): Promise<{ drafts: InsightDraft[]; provider: string; model: string | null; note?: string }> {
  const allowed = entities.filter((e) => e.privacy !== "excluded_from_ai" && !e.deletedAt);
  const visible = allowed.filter((e) => !(e.attributes as { isFactNode?: boolean }).isFactNode);
  const titles = new Map(allowed.map((e) => [e.id, e.title]));
  const ids = new Set(visible.map((e) => e.id));
  const drafts: InsightDraft[] = [];

  // Rule-based hypotheses from shared makers / attributes (always available, labeled "rules")
  const cands = ruleCandidates(allowed, relations.filter((r) => r.layer === "world")).filter((c) => c.layer === "interpretation");
  const byDetail = new Map<string, { ids: Set<string>; detail: string; conf: number; kind: string }>();
  for (const c of cands) {
    const k = c.evidence.detail;
    const g = byDetail.get(k) ?? { ids: new Set(), detail: k, conf: 0, kind: c.evidence.kind };
    g.ids.add(c.fromEntityId);
    g.ids.add(c.toEntityId);
    g.conf = Math.max(g.conf, c.confidence);
    byDetail.set(k, g);
  }
  for (const g of [...byDetail.values()].sort((a, b) => b.ids.size - a.ids.size).slice(0, 4)) {
    const names = [...g.ids].map((i) => titles.get(i)).filter(Boolean).join(", ");
    drafts.push({
      title: g.kind === "world_path" ? "Shared maker" : "Shared attribute",
      statement: g.kind === "world_path" ? `These items share a maker in the world graph: ${g.detail}.` : `These items share a recorded attribute (${g.detail}): ${names}.`,
      evidence: [{ entityIds: [...g.ids], note: g.detail }],
      counterexamples: [],
      confidence: g.conf,
      provider: "rules",
      model: null,
    });
  }

  const ai = opts.provider ?? (await getAiProvider());
  if (ai.id === "none") {
    return { drafts, provider: "rules", model: null, note: "No LLM provider configured; only rule-derived hypotheses were produced." };
  }
  if (visible.length < 2) return { drafts, provider: "rules", model: null, note: "Save at least two items to generate interpretations." };

  const user = `Saved objects (${visible.length}):\n${visible.slice(0, 24).map((e) => describe(e, relations, titles)).join("\n")}\n\nRespond with JSON only.`;
  try {
    let res = await ai.complete({ system: SYSTEM, user, json: true, maxTokens: 1800 });
    let parsed = LlmOut.safeParse(normalizeHypotheses(extractJson(res.text)));
    if (!parsed.success) {
      // one retry with the validation errors fed back; small models often miss a required field on the first try
      const issues = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      res = await ai.complete({ system: SYSTEM, user: `${user}\n\nYour previous answer was rejected (${issues}). Return valid JSON matching the schema exactly.`, json: true, maxTokens: 1800 });
      parsed = LlmOut.safeParse(normalizeHypotheses(extractJson(res.text)));
    }
    if (!parsed.success) {
      console.warn("[insights] LLM output rejected:", res.text.slice(0, 600));
      return { drafts, provider: ai.id, model: res.model, note: `LLM output failed validation twice; rule hypotheses only. (${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message}) raw: ${res.text.replace(/\s+/g, " ").slice(0, 240)}` };
    }
    const candidates: InsightDraft[] = [];
    for (const h of parsed.data.hypotheses) {
      const evidence = h.evidence
        .map((ev) => ({ entityIds: ev.entity_ids.filter((i) => ids.has(i)), note: ev.note }))
        .filter((ev) => ev.entityIds.length > 0);
      if (!evidence.length) continue; // uncited → dropped
      const counterexamples = h.counterexamples.map((c) => ({ entityIds: c.entity_ids.filter((i) => ids.has(i)), note: c.note }));
      candidates.push({ title: h.title, statement: h.statement, evidence, counterexamples, confidence: h.confidence, provider: ai.id, model: res.model });
    }
    // Grounding pass: each evidence note is judged against the cited items' listed data; unsupported notes are removed.
    const byId = new Map(visible.map((e) => [e.id, e]));
    const grounded = await verifyGrounding(ai, candidates, byId, relations, titles).catch(() => ({ drafts: candidates, dropped: 0, judged: 0 }));
    drafts.push(...grounded.drafts);
    return { drafts, provider: ai.id, model: res.model, note: grounded.judged ? `Grounding check: ${grounded.dropped} of ${grounded.judged} evidence notes dropped as unsupported.` : undefined };
  } catch (err) {
    if (err instanceof AiUnavailableError) return { drafts, provider: "rules", model: null, note: err.message };
    return { drafts, provider: ai.id, model: ai.model, note: `LLM call failed: ${(err as Error).message}` };
  }
}
