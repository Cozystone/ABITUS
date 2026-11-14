/** Browser-side fetch helper. */
export async function api<T>(url: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const res = await fetch(url, {
    ...rest,
    headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...(rest.headers ?? {}) },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `${res.status} ${res.statusText}`);
  return data as T;
}

export const KIND_COLORS: Record<string, string> = {
  image: "#5e7466",
  text: "#4a4a48",
  url: "#6b6b68",
  film: "#1a1a1a",
  music: "#21409a",
  album: "#1f2e5c",
  artist: "#5b2a86",
  person: "#6e2f23",
  place: "#1f5a4b",
  object: "#8a6d2f",
  brand: "#5f6b73",
  artwork: "#a8862a",
  video: "#3a3a38",
  experience: "#1f7a5a",
  note: "#6b6b68",
  food: "#b5532f",
};

/**
 * Typographic covers: a thing without an image still gets a cover — a flat colour field per kind with the title set
 * large, like a sleeve or a book jacket. Flat fields only (no gradients); every pair passes WCAG AA for large text.
 */
export const KIND_FIELDS: Record<string, { bg: string; fg: string }> = {
  film: { bg: "#1a1a1a", fg: "#f7f7f5" },
  video: { bg: "#3a3a38", fg: "#f7f7f5" },
  music: { bg: "#21409a", fg: "#ffffff" },
  album: { bg: "#1f2e5c", fg: "#ffffff" },
  artist: { bg: "#5b2a86", fg: "#ffffff" },
  person: { bg: "#6e2f23", fg: "#ffffff" },
  place: { bg: "#1f5a4b", fg: "#ffffff" },
  object: { bg: "#d8c7a6", fg: "#171717" },
  brand: { bg: "#bfc5c9", fg: "#171717" },
  artwork: { bg: "#ead9a0", fg: "#171717" },
  food: { bg: "#f2c6ae", fg: "#171717" },
  url: { bg: "#dededa", fg: "#171717" },
  image: { bg: "#c9d2cb", fg: "#171717" },
  text: { bg: "#ffffff", fg: "#171717" },
  note: { bg: "#ffffff", fg: "#171717" },
  experience: { bg: "#e4e4df", fg: "#171717" },
};
