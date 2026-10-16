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
  image: "#8a8574",
  text: "#4a4739",
  url: "#2f4f8f",
  film: "#b5452b",
  music: "#7a4c9a",
  album: "#5c3f7a",
  artist: "#9a4c7a",
  person: "#3b6b3a",
  place: "#1f7a7a",
  object: "#9a6a1b",
  brand: "#6b5b3a",
  artwork: "#c2622f",
  video: "#8f2f4f",
  experience: "#2f8f6b",
  note: "#6b6b6b",
  food: "#a35a2a",
};
