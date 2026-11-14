import { withUser } from "@/lib/api";
import { search } from "@/lib/search";
import { getLocale } from "@/lib/i18n-server";

export async function GET(req: Request) {
  return withUser(async (user) => search(user.workspaceId, new URL(req.url).searchParams.get("q") ?? "", { locale: await getLocale() }));
}
