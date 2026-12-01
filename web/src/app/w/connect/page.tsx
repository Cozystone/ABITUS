import { ShareTaste } from "@/components/connect/ShareTaste";
import { listEntities } from "@/lib/services/workspace";
import { headers } from "next/headers";
import { requireUser } from "@/lib/auth";
import { getLocale } from "@/lib/i18n-server";
import { t } from "@/lib/i18n";
import { providerCards } from "@/lib/connect";
import { listAiTokens } from "@/lib/mcp/auth";
import { ConnectPanel, type Notice } from "@/components/connect/ConnectPanel";
import { AiTokens } from "@/components/connect/AiTokens";

export const dynamic = "force-dynamic";

const PROD_MCP_URL = "https://motive-blue.vercel.app/api/mcp";

/** The callback redirects here with ?connected=<provider> or ?error=<message>; that becomes the first notice. */
function noticeFromParams(params: { connected?: string; error?: string }): Notice | null {
  if (params.connected) return { kind: "ok", text: `${params.connected} 연결됨. 이제 동기화할 수 있어요.` };
  if (params.error) return { kind: "error", text: params.error };
  return null;
}

/** The MCP connector URL: the production host, else this deployment's own origin (dev server, preview). */
async function connectorUrl(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  if (/(^|\.)motive-blue\.vercel\.app$/.test(host)) return PROD_MCP_URL;
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return host ? `${proto}://${host}/api/mcp` : PROD_MCP_URL;
}

/** Connected accounts (Track B): official API imports with their real state, plus the AI context gateway. */
export default async function ConnectPage({ searchParams }: { searchParams: Promise<{ connected?: string; error?: string }> }) {
  const user = await requireUser();
  const [cards, tokens, params, mcpUrl,picks] = await Promise.all([providerCards(user.workspaceId), listAiTokens(user.workspaceId), searchParams, connectorUrl(),listEntities(user.workspaceId,{limit:8,picksOnly:true})]);
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:px-6" data-testid="connect-page">
      <h1 className="t-display">{t(await getLocale(), "connect.title")}</h1>
      <ShareTaste titles={picks.filter(p=>p.privacy!=="excluded_from_ai").map(p=>p.title)}/>
      <a className="chip" href="/w/import">링크 · 파일로 가져오기 ↗</a>
      <ConnectPanel initialCards={cards} initialNotice={noticeFromParams(params)} />
      <details className="mt-6"><summary>고급 연결 설정</summary><AiTokens initialTokens={tokens} connectorUrl={mcpUrl} /></details>
    </div>
  );
}
