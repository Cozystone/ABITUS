/**
 * Pure ranking helpers for the associative search (unit-tested).
 *
 * The engine answers "what does this bring to mind in my world", not "which pictures match": three signals are fused
 * — the words (lexical), the meaning (embedding distance) and the connections (graph neighbours of the direct hits) —
 * and the result list is interleaved by kind so text, people, places and music surface next to images.
 */

export interface Scored<T> {
  item: T;
  score: number;
  /** why it is here, in the order the signals fired */
  why: string[];
}

/** Lexical score in [0,1]: exact title > title contains > any field contains; every query token must hit somewhere. */
export function lexicalScore(query: string, fields: { title: string; subtitle?: string | null; tags?: string[]; text?: string | null; description?: string | null }): number {
  const norm = (s: string) => s.toLowerCase().normalize("NFKC").replace(/\s+/g, " ").trim();
  const q = norm(query);
  if (!q) return 0;
  const title = norm(fields.title);
  if (title === q) return 1;
  const hay = norm([fields.title, fields.subtitle ?? "", (fields.tags ?? []).join(" "), fields.text ?? "", fields.description ?? ""].join(" \n "));
  const tokens = q.split(" ").filter(Boolean);
  if (!tokens.every((t) => hay.includes(t))) return 0;
  if (title.includes(q)) return 0.85;
  if (tokens.every((t) => title.includes(t))) return 0.75;
  if ((fields.tags ?? []).some((t) => norm(t) === q)) return 0.7;
  return 0.5;
}

/** Reciprocal-rank fusion over several ranked id lists; `weights` scale each list's contribution. */
export function fuse(lists: { ids: string[]; weight: number }[], k = 20): Map<string, number> {
  const out = new Map<string, number>();
  for (const { ids, weight } of lists) ids.forEach((id, rank) => out.set(id, (out.get(id) ?? 0) + weight / (k + rank)));
  return out;
}

/**
 * Interleave by kind: walk the score-sorted list and never let one kind run more than `maxRun` in a row while other
 * kinds are still waiting. Order inside a kind is preserved.
 */
export function diversify<T>(sorted: T[], kindOf: (t: T) => string, maxRun = 2): T[] {
  const queue = [...sorted];
  const out: T[] = [];
  let run = 0;
  let last = "";
  while (queue.length) {
    let idx = 0;
    if (run >= maxRun) {
      const alt = queue.findIndex((x) => kindOf(x) !== last);
      if (alt > 0) idx = alt;
    }
    const [next] = queue.splice(idx, 1);
    const k = kindOf(next);
    run = k === last ? run + 1 : 1;
    last = k;
    out.push(next);
  }
  return out;
}
