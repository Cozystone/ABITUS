import { headers } from "next/headers";
import { requireUser } from "@/lib/auth";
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
  const [cards, tokens, params, mcpUrl] = await Promise.all([providerCards(user.workspaceId), listAiTokens(user.workspaceId), searchParams, connectorUrl()]);
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:px-6" data-testid="connect-page">
      <h1 className="t-display">이미 좋아하던 것들을 가져와 볼까?</h1>
      <p className="t-body mt-2 max-w-xl text-ink-2">
        Spotify, YouTube, Pinterest 같은 서비스에 흩어진 취향을 공식 API로 가져옵니다. 토큰은 서버에만 암호화되어 저장되고, 모든 항목에 출처가 남습니다. 파일로 가져오려면{" "}
        <a className="underline" href="/w/import">
          내보내기 파일 가져오기
        </a>
        를 쓰세요.
      </p>
      <ConnectPanel initialCards={cards} initialNotice={noticeFromParams(params)} />
      <AiTokens initialTokens={tokens} connectorUrl={mcpUrl} />
    </div>
  );
}
