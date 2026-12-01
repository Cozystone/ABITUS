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
  const [cards, tokens, params, mcpUrl] = await Promise.all([providerCards(user.workspaceId), listAiTokens(user.workspaceId), searchParams, connectorUrl()]);
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:px-6" data-testid="connect-page">
      <h1 className="t-display">{t(await getLocale(), "connect.title")}</h1>
      <section className="my-5 rounded-2xl border border-line bg-white p-6">
        <h2 className="text-lg font-semibold">ChatGPT에 내 취향 연결</h2>
        <p className="my-3 text-sm">연결을 승인하면 ChatGPT가 대화에 필요한 취향 요약과 저장한 작품을 ABITUS에서 조회해요. AI에서 제외한 항목은 공유되지 않아요.</p>
        <a className="btn-primary" href={process.env.CHATGPT_APP_URL || "https://chatgpt.com/#settings/Connectors"} target="_blank" rel="noreferrer">{process.env.CHATGPT_APP_URL ? "ChatGPT에서 연결" : "ChatGPT 앱 설정 열기"} ↗</a>
        <details className="mt-4 text-sm"><summary>처음 연결하기</summary>
          <p className="my-2">사용자 지정 앱을 추가할 수 있는 ChatGPT 계정에서 ABITUS를 등록하고 OAuth를 선택하세요. ABITUS 로그인 후 읽기 권한을 승인하면 대화에서 앱을 사용할 수 있어요.</p>
          <div>MCP 서버 <code>{mcpUrl}</code></div><div>클라이언트 ID <code>abitus-chatgpt</code></div>
        </details>
      </section>
      <a className="chip" href="/w/import">링크 · 파일로 가져오기 ↗</a>
      <ConnectPanel initialCards={cards} initialNotice={noticeFromParams(params)} />
      <details className="mt-6"><summary>고급 연결 설정</summary><AiTokens initialTokens={tokens} connectorUrl={mcpUrl} /></details>
    </div>
  );
}
