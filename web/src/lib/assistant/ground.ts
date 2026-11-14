/**
 * Keep only what is about the person's own things: sentences that name at least one listed title, word for word.
 * A sentence that names none (a closing remark, praise, a guess about the person) is dropped; if nothing is left,
 * nothing is said. Pure, so it can be tested without a model.
 */
export function grounded(text: string, found: { title: string }[]): string {
  const titles = found.map((e) => e.title.toLowerCase()).filter((t) => t.length >= 2);
  // protect the full stops inside titles ("Less, but better.") while splitting into sentences
  let masked = text.trim();
  const holes: string[] = [];
  for (const e of [...found].sort((a, b) => b.title.length - a.title.length)) {
    if (e.title.length < 2) continue;
    const i = masked.toLowerCase().indexOf(e.title.toLowerCase());
    if (i >= 0) {
      holes.push(masked.slice(i, i + e.title.length));
      masked = `${masked.slice(0, i)}\u0000${holes.length - 1}\u0000${masked.slice(i + e.title.length)}`;
    }
  }
  const restore = (x: string) => x.replace(/\u0000(\d+)\u0000/g, (_, n) => holes[Number(n)]);
  const sentences = masked.split(/(?<=[.!?。])\s+/).map(restore).map((x) => x.trim()).filter(Boolean);
  const kept = sentences.filter((x) => titles.some((t) => x.toLowerCase().includes(t)));
  return kept.join(" ").slice(0, 600);
}
