import { redirect } from "next/navigation";

/** Legacy route → My World gallery (data and query params preserved). */
export default async function LegacyArchive({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string }> }) {
  const { q, kind } = await searchParams;
  const p = new URLSearchParams({ view: "gallery" });
  if (q) p.set("q", q);
  if (kind) p.set("kind", kind);
  redirect(`/w/world?${p.toString()}`);
}
