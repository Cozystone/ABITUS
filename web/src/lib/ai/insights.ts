/**
 * Taste insight generation. Combines rule candidates (always) with LLM hypotheses (when a provider exists).
 * The LLM is constrained to cite entity ids it was given; uncited claims are dropped. Output is stored as
 * taste_hypothesis rows with status "proposed" until the user responds.
 */
import { z } from "zod";
import type { Entity, Relation } from "@/lib/db/schema";
import { getAiProvider } from "./providers";
import { AiUnavailableError } from "./types";
import { ruleCandidates } from "@/lib/ontology/rules";

export interface InsightDraft {
  title: string;
  statement: string;
  evidence: { entityIds: string[]; note: string }[];
  counterexamples: { entityIds: string[]; note: string }[];
  confidence: number;
  provider: string;
  model: string | null;
}

const LlmOut = z.object({
  hypotheses: z
    .array(
      z.object({
        title: z.string().min(3).max(120),
        statement: z.string().min(10).max(600),
        evidence: z.array(z.object({ entity_ids: z.array(z.string()).min(1), note: z.string().max(300) })).min(1),
        counterexamples: z.array(z.object({ entity_ids: z.array(z.string()), note: z.string().max(300) })).default([]),
        confidence: z.number().min(0).max(1),
      }),
    )
    .max(6),
});

const SYSTEM = `You are the interpretation layer of MOTIVE, a personal taste operating system.
You receive a user's saved cultural objects (films, music, places, objects, images, quotes) with verified facts.
Propose at most 5 hypotheses about what connects them. Rules:
- A hypothesis is about qualities (structure, materiality, rhythm, light, restraint, improvisation, time, texture, scale, humour...) — not personality, not psychology, not diagnosis, not "vintage vibe"-style labels.
- Every hypothesis MUST cite entity ids from the list as evidence, with a one-line note explaining the link.
- Include counterexamples from the list when they weaken the hypothesis. Lower confidence when evidence is thin or single-domain.
- Prefer cross-domain connections (a film and a building, a track and a place). Do not force connections; fewer, stronger hypotheses are better.
- Write statements as tentative interpretations ("may", "seems", "one reading is"), in the user's language if obvious, else English.
Return ONLY JSON: {"hypotheses":[{"title","statement","evidence":[{"entity_ids":[],"note"}],"counterexamples":[{"entity_ids":[],"note"}],"confidence"}]}`;

function describe(e: Entity, rels: Relation[], titles: Map<string, string>): string {
  const facts = rels
    .filter((r) => r.fromEntityId === e.id && r.layer === "world")
    .slice(0, 6)
    .map((r) => `${r.predicate}: ${titles.get(r.toEntityId) ?? r.toEntityId}`);
  const attrs = Object.entries(e.attributes ?? {})
    .filter(([, v]) => typeof v === "string" || Array.isArray(v))
    .slice(0, 6)
    .map(([k, v]) => `${k}=${Array.isArray(v) ? v.slice(0, 3).join("/") : v}`);
  return `- id=${e.id} kind=${e.kind} title="${e.title}"${e.year ? ` year=${e.year}` : ""}${e.subtitle ? ` subtitle="${e.subtitle}"` : ""}${e.tags?.length ? ` tags=${e.tags.slice(0, 5).join(",")}` : ""}${attrs.length ? ` attrs[${attrs.join("; ")}]` : ""}${facts.length ? ` facts[${facts.join("; ")}]` : ""}${e.description ? ` note="${e.description.slice(0, 160)}"` : ""}`;
}

/**
 * @param entities every workspace entity (saved items AND provider fact nodes) — fact nodes supply titles for world paths
 */
export async function generateInsights(entities: Entity[], relations: Relation[]): Promise<{ drafts: InsightDraft[]; provider: string; model: string | null; note?: string }> {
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

  const ai = await getAiProvider();
  if (ai.id === "none") {
    return { drafts, provider: "rules", model: null, note: "No LLM provider configured; only rule-derived hypotheses were produced." };
  }
  if (visible.length < 2) return { drafts, provider: "rules", model: null, note: "Save at least two items to generate interpretations." };

  const user = `Saved objects (${visible.length}):\n${visible.slice(0, 40).map((e) => describe(e, relations, titles)).join("\n")}\n\nRespond with JSON only.`;
  try {
    const res = await ai.complete({ system: SYSTEM, user, json: true, maxTokens: 1800 });
    const jsonText = res.text.slice(res.text.indexOf("{"), res.text.lastIndexOf("}") + 1);
    const parsed = LlmOut.safeParse(JSON.parse(jsonText));
    if (!parsed.success) return { drafts, provider: ai.id, model: res.model, note: "LLM output failed validation; rule hypotheses only." };
    for (const h of parsed.data.hypotheses) {
      const evidence = h.evidence
        .map((ev) => ({ entityIds: ev.entity_ids.filter((i) => ids.has(i)), note: ev.note }))
        .filter((ev) => ev.entityIds.length > 0);
      if (!evidence.length) continue; // uncited → dropped
      const counterexamples = h.counterexamples.map((c) => ({ entityIds: c.entity_ids.filter((i) => ids.has(i)), note: c.note }));
      drafts.push({ title: h.title, statement: h.statement, evidence, counterexamples, confidence: h.confidence, provider: ai.id, model: res.model });
    }
    return { drafts, provider: ai.id, model: res.model };
  } catch (err) {
    if (err instanceof AiUnavailableError) return { drafts, provider: "rules", model: null, note: err.message };
    return { drafts, provider: ai.id, model: ai.model, note: `LLM call failed: ${(err as Error).message}` };
  }
}
