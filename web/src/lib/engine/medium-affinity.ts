type Evidence = { kind: string; tags?: string[]; facets?: string[]; weight?: number };

export function medium(kind: string) {
  if (kind === "image" || kind === "artwork") return "visual";
  if (["music", "album", "artist"].includes(kind)) return "music";
  if (["text", "note", "experience"].includes(kind)) return "reading";
  return kind;
}

const normalize = (s: string) => s.normalize("NFKC").trim().toLowerCase();

export function mediumAffinity(kind: string, facts: string[], evidence: Evidence[]) {
  const wanted = new Set(facts.map(normalize).filter(Boolean));
  if (!wanted.size) return 0;
  let best = 0;
  for (const thing of evidence) {
    if (medium(thing.kind) !== medium(kind)) continue;
    const known = new Set([...(thing.tags ?? []), ...(thing.facets ?? [])].map(normalize));
    let matches = 0;
    for (const fact of wanted) if (known.has(fact)) matches++;
    best = Math.max(best, Math.min(1, thing.weight ?? 1) * Math.min(2, matches) / 2);
  }
  return best;
}
