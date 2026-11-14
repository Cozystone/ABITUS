import { requireUser } from "@/lib/auth";
import { getLocale } from "@/lib/i18n-server";
import { search } from "@/lib/search";
import { SearchResults } from "@/components/search/SearchResults";

export const dynamic = "force-dynamic";

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireUser();
  const { q = "" } = await searchParams;
  const locale = await getLocale();
  const result = await search(user.workspaceId, q, { locale });
  return (
    <div className="mx-auto max-w-[1240px] px-4 py-8 md:px-8" data-testid="search-page">
      <SearchResults key={q} result={JSON.parse(JSON.stringify(result))} />
    </div>
  );
}
