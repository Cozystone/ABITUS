/** Asks every open source one question and prints what came back: npx tsx scripts/open-sources-check.mts "jazz" */
import { searchArtic, searchCommons, searchCleveland, searchOpenLibrary, searchWikipedia } from "../src/lib/providers/open";
const q = process.argv[2] ?? "jazz";
for (const [name, fn] of Object.entries({ artic: searchArtic, commons: searchCommons, cleveland: searchCleveland, openlibrary: searchOpenLibrary, wikipedia: searchWikipedia })) {
  const t0 = Date.now();
  try {
    const r = await fn(q, 4);
    console.log(`${name}: ${r.length} in ${Date.now() - t0}ms`, r.slice(0, 3).map((c) => `${c.kind}|${c.title.slice(0, 40)}|${c.subtitle?.slice(0, 24) ?? ""}|cover:${!!c.coverUrl}`).join("  ;  "));
  } catch (e) {
    console.log(`${name}: FAILED ${(e as Error).message.slice(0, 160)}`);
  }
}
