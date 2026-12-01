/**
 * Where a kept thing came from, and what that says. Pure; the charter is docs/ENGINE.md.
 *
 * Connecting an account pours in hundreds of things at once. They are the person's, but they do not all mean the
 * same: a thing typed in by hand was chosen on purpose; a "like" is a statement; a playlist the person named is a
 * collection they made; a save-for-later pile is mostly forgotten. And the day of the import says nothing: what
 * matters is the day the person actually liked or added the thing.
 *
 *   keptAt     — when the person kept it: the provider's "added" date when there is one, else the row's date
 *   keepWeight — how much one thing says about the person (0..1)
 *   tempered   — a bulk source counts with diminishing returns, so one connected account cannot become the whole
 *                portrait
 */

export interface Kept {
  createdAt: Date | string;
  attributes?: Record<string, unknown> | null;
  externalIds?: Record<string, string> | null;
}

const ISO = /^\d{4}-\d{2}-\d{2}/;

export function keptAt(e: Kept): Date {
  const a = e.attributes ?? {};
  for (const k of ["addedAt", "watchedDate", "savedAt"]) {
    const v = a[k];
    if (typeof v === "string" && ISO.test(v)) {
      const d = new Date(v);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }
  return new Date(e.createdAt);
}

/** Playlists that are a pile to get back to, not a collection. */
const LATER = /(watch\s*later|later|나중에|볼\s*것|볼거|to\s*watch|to\s*read|read\s*later|saved|임시|temp|queue|대기)/i;
const LIKED = /^(LL|LM)$/;

export function isBulk(e: Kept): boolean {
  const a = e.attributes ?? {};
  if (a.picked === true) return false;
  return a.history === true || typeof a.playlist === "string" || typeof a.addedAt === "string" || typeof a.watchedDate === "string" || a.library === true || a.imported === true;
}

export function keepWeight(e: Kept): number {
  if (!isBulk(e)) return 1; // handed over one at a time
  const a = e.attributes ?? {};
  // watched, not chosen: one viewing says little; coming back to it says more
  if (a.history === true && a.liked !== true) return Math.min(0.55, 0.15 + 0.1 * Math.max(0, (typeof a.watchCount === "number" ? a.watchCount : 1) - 1));
  if (a.liked === true || (typeof a.playlistId === "string" && LIKED.test(a.playlistId)) || a.playlist === "Liked videos") return 0.7; // a statement, made in passing
  if (typeof a.rating === "number" && a.rating > 0) return 0.8; // rated on purpose
  const lists = [a.playlist, ...(Array.isArray(a.playlists) ? a.playlists : [])].filter((x): x is string => typeof x === "string");
  if (lists.length && lists.every((l) => LATER.test(l))) return 0.1; // put aside and mostly forgotten
  if (lists.length) return 0.45; // a collection the person named
  return 0.5; // a library entry without more to go on
}

/**
 * Diminishing returns for what arrived in bulk: the first few count nearly in full, hundreds add little.
 * tempered(1) = 1, tempered(16) = 7, tempered(100) = 19, tempered(400) = 39.
 */
export function tempered(mass: number): number {
  return mass <= 1 ? mass : 2 * Math.sqrt(mass) - 1;
}
