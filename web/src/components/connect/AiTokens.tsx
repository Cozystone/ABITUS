"use client";
/**
 * AI access tokens for the ABITUS Context Gateway (remote MCP). The raw token is shown once; Claude custom connectors
 * take it as a bearer header. ChatGPT needs OAuth 2.1 + organisation verification and is marked "in preparation".
 */
import { useState } from "react";
import type { TokenView } from "@/lib/mcp/auth";

export function AiTokens({ initialTokens, connectorUrl }: { initialTokens: TokenView[]; connectorUrl: string }) {
  const [tokens, setTokens] = useState<TokenView[]>(initialTokens);
  const [name, setName] = useState("Claude");
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const url = connectorUrl;

  async function reload() {
    const r = await fetch("/api/ai-tokens").then((x) => x.json());
    if (r.tokens) setTokens(r.tokens);
  }

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ai-tokens", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? res.statusText);
      setFresh(j.token as string);
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setBusy(true);
    try {
      await fetch(`/api/ai-tokens?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      await reload();
    } finally {
      setBusy(false);
    }
  }

  const active = tokens.filter((t) => !t.revokedAt);
  return (
    <section id="ai-tokens" className="card mt-8 p-4" data-testid="ai-tokens">
      <div className="label">AI 연결 (Claude · ChatGPT)</div>
      <h2 className="t-title mt-1">내 취향을 아는 AI</h2>
      <p className="t-small mt-1 text-ink-2">
        ABITUS는 읽기 전용 MCP 서버를 제공합니다. Claude에 커스텀 커넥터로 추가하면 대화 중에 내 아카이브를 검색하고, 취향 요약과 항목 사이의 연결을 물어볼 수 있어요. AI에서 제외한 항목은 절대 전달되지 않고, 모든 호출은 기록됩니다.
      </p>
      <dl className="mt-3 grid gap-1 t-small">
        <dt className="label">커넥터 URL</dt>
        <dd>
          <code className="select-all" data-testid="mcp-url">
            {url}
          </code>
        </dd>
      </dl>
      <ol className="t-small mt-3 list-decimal space-y-1 pl-5 text-ink-2">
        <li>아래에서 토큰을 만들고 한 번만 보이는 값을 복사합니다.</li>
        <li>
          Claude → 설정 → 커넥터 → <strong>커스텀 커넥터 추가</strong> → 위 URL을 넣고, 고급 설정의 헤더에 <code>Authorization: Bearer &lt;토큰&gt;</code>을 입력합니다.
        </li>
        <li>
          대화에서 커넥터를 켜고 &ldquo;내 아카이브에서 70년대 재즈 찾아줘&rdquo;처럼 물어보세요. 도구: search_my_archive · get_my_taste_context · explain_cultural_connection · get_my_experiences
        </li>
      </ol>
      <p className="t-micro mt-2 text-ink-3" data-testid="chatgpt-status">
        ChatGPT에서는 위 URL을 OAuth 커넥터로 등록하세요. 클라이언트 ID는 abitus-chatgpt, 권한은 읽기 전용입니다.
      </p>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="t-small">
          <span className="label block">토큰 이름</span>
          <input className="input mt-1 max-w-[220px]" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} data-testid="ai-token-name" />
        </label>
        <button className="btn btn-primary" type="button" disabled={busy || !name.trim()} onClick={create} data-testid="ai-token-create">
          토큰 만들기
        </button>
      </div>
      {error && <p className="t-small mt-2 text-ink">{error}</p>}
      {fresh && (
        <div className="card mt-3 p-3" data-testid="ai-token-fresh">
          <p className="t-small">지금 복사하세요. 이 값은 다시 보여주지 않습니다.</p>
          <code className="t-small mt-1 block break-all select-all" data-testid="ai-token-value">
            {fresh}
          </code>
          <button
            className="btn mt-2"
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(fresh);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {
                /* clipboard may be unavailable */
              }
            }}
          >
            {copied ? "복사됨" : "복사"}
          </button>
        </div>
      )}
      <ul className="mt-4 divide-y divide-line" data-testid="ai-token-list">
        {active.length === 0 && <li className="t-small py-2 text-ink-3">아직 토큰이 없습니다.</li>}
        {active.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-2 py-2 t-small" data-testid="ai-token-row">
            <span>
              {t.name} <span className="text-ink-3">· 만든 날 {t.createdAt.slice(0, 10)} · 마지막 사용 {t.lastUsedAt ? t.lastUsedAt.slice(0, 16).replace("T", " ") : "없음"}</span>
            </span>
            <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => revoke(t.id)}>
              폐기
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
