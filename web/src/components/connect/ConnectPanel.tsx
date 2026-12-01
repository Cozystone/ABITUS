"use client";
/**
 * One card per provider with its real state (ready / needs credentials / connected / revoked / unsupported) and the
 * actions that apply: connect (redirect, MusicKit or picker), sync, disconnect. Korean first; provider names in English.
 */
import { useCallback, useEffect, useState } from "react";
import { useShell } from "@/components/shell/ShellContext";
import type { ProviderCard } from "@/lib/connect";

type Card = ProviderCard;

declare global {
  interface Window {
    MusicKit?: {
      configure(cfg: { developerToken: string; app: { name: string; build: string } }): Promise<{ authorize(): Promise<string> }>;
    };
  }
}

const KIND_KO: Record<string, string> = { oauth: "OAuth 2.0 (PKCE)", musickit: "MusicKit JS", picker: "OAuth + Picker", none: "" };

function fmt(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function statusText(c: Card): string {
  switch (c.status) {
    case "ready":
      return "연결 가능";
    case "needs_credentials":
      return "자격 증명 필요";
    case "unsupported":
      return "지원 안 됨";
    case "connected":
      return c.account?.lastSyncAt ? `연결됨 · 마지막 동기화 ${fmt(c.account.lastSyncAt)}` : "연결됨 · 아직 동기화 전";
    case "expired":
      return "만료됨 · 다시 연결 필요";
    case "revoked":
      return "연결 해제됨 · 다시 연결 가능";
    case "error":
      return "오류 · 다시 시도";
  }
}

async function loadMusicKit(): Promise<NonNullable<Window["MusicKit"]>> {
  if (window.MusicKit) return window.MusicKit;
  await new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://js-cdn.music.apple.com/musickit/v3/musickit.js";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("MusicKit JS could not be loaded"));
    document.head.appendChild(s);
  });
  if (!window.MusicKit) throw new Error("MusicKit JS did not initialise");
  return window.MusicKit;
}

export type Notice = { kind: "ok" | "error"; text: string };

export function ConnectPanel({ initialCards, initialNotice = null }: { initialCards: Card[]; initialNotice?: Notice | null }) {
  const [cards, setCards] = useState<Card[]>(initialCards);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(initialNotice);
  const [progress, setProgress] = useState<Record<string, string>>({});
  const { bump } = useShell();

  const reload = useCallback(async () => {
    const r = await fetch("/api/connect").then((x) => x.json());
    if (r.providers) setCards(r.providers as Card[]);
  }, []);

  useEffect(() => {
    // drop the one-shot query string so a reload does not repeat the notice
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function sync(id: string) {
    setBusy(id);
    setNotice(null);
    setProgress((s) => ({ ...s, [id]: "라이브러리 읽는 중…" }));
    try {
      const res = await fetch(`/api/connect/${id}/sync`, { method: "POST" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? res.statusText);
      const jobId = j.jobId as string | null;
      if (jobId && j.job?.status !== "done") {
        for (let i = 0; i < 120; i++) {
          await new Promise((r) => setTimeout(r, 1500));
          const job = (await fetch(`/api/import/${jobId}`).then((r) => r.json())).job;
          setProgress((s) => ({ ...s, [id]: `저장 중 ${job.processed}/${job.total}` }));
          if (job.status === "done" || job.status === "failed") break;
        }
      }
      setNotice({ kind: "ok", text: `${id}: ${j.fetched}개 읽음, 새 항목 ${j.new}개, 이미 있던 항목 ${j.alreadySynced + (j.job?.duplicates ?? 0)}개.` });
      bump();
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    } finally {
      setProgress((s) => ({ ...s, [id]: "" }));
      setBusy(null);
      await reload();
    }
  }

  async function disconnect(id: string) {
    setBusy(id);
    setNotice(null);
    try {
      const res = await fetch(`/api/connect/${id}`, { method: "DELETE" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? res.statusText);
      setNotice({ kind: "ok", text: `${id} 연결을 해제했어요. 가져온 항목은 그대로 남아 있습니다.` });
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(null);
      await reload();
    }
  }

  async function connectAppleMusic() {
    setBusy("applemusic");
    setNotice(null);
    try {
      const dev = await fetch("/api/connect/applemusic/developer-token").then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? r.statusText);
        return j.token as string;
      });
      const mk = await loadMusicKit();
      const instance = await mk.configure({ developerToken: dev, app: { name: "ABITUS", build: "0.1" } });
      const userToken = await instance.authorize();
      const res = await fetch("/api/connect/applemusic/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ musicUserToken: userToken }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? res.statusText);
      setNotice({ kind: "ok", text: "Apple Music 연결됨. 이제 동기화할 수 있어요." });
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(null);
      await reload();
    }
  }

  async function pickPhotos() {
    setBusy("googlephotos");
    setNotice(null);
    try {
      const res = await fetch("/api/connect/googlephotos/picker", { method: "POST" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? res.statusText);
      window.open(j.pickerUri as string, "_blank", "noopener");
      setProgress((s) => ({ ...s, googlephotos: "새 탭에서 사진을 고르고 '완료'를 누르세요…" }));
      for (let i = 0; i < 200; i++) {
        await new Promise((r) => setTimeout(r, Math.max(2000, j.pollMs ?? 3000)));
        const st = await fetch(`/api/connect/googlephotos/picker/${encodeURIComponent(j.sessionId)}`).then((r) => r.json());
        if (st.status === "done") {
          setNotice({ kind: "ok", text: `Google Photos: ${st.picked}장 중 ${st.created}장 저장, ${st.duplicates}장은 이미 있음${st.failed ? `, ${st.failed}장 실패` : ""}.` });
          bump();
          break;
        }
        if (st.error) throw new Error(st.error);
      }
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    } finally {
      setProgress((s) => ({ ...s, googlephotos: "" }));
      setBusy(null);
      await reload();
    }
  }

  return (
    <div className="mt-6 space-y-4" data-testid="connect-panel">
      {notice && (
        <div className={`card p-3 t-small ${notice.kind === "error" ? "border-[var(--accent)] text-ink" : "text-ink-2"}`} role="status" data-testid="connect-notice">
          {notice.text}
        </div>
      )}
      <section className="grid gap-3 sm:grid-cols-2" data-testid="connect-cards">
        {cards.map((c) => {
          const connected = c.status === "connected";
          const canStart = c.status === "ready" || c.status === "revoked" || c.status === "expired" || c.status === "error";
          const ls = c.account?.lastSync;
          return (
            <div key={c.id} className="card flex flex-col p-4" data-testid={`connect-card-${c.id}`} data-status={c.status}>
              <div className="flex items-start justify-between gap-2">
                <h2 className="t-h">{c.label}</h2>
                {c.authKind !== "none" && <span className="label">{KIND_KO[c.authKind]}</span>}
              </div>
              <p className="t-small mt-1" data-testid={`connect-status-${c.id}`} data-status={c.status}>
                {statusText(c)}
                {c.account?.displayName && connected ? ` · ${c.account.displayName}` : ""}
              </p>
              {c.status === "needs_credentials" && (
                <p className="t-micro mt-2 text-ink-3">
                  운영자가 Vercel 환경 변수에 설정해야 합니다: <code className="text-ink-2">{c.envVars.join(", ")}</code>
                  {c.docsUrl && (
                    <>
                      {" · "}
                      <a className="underline" href={c.docsUrl} target="_blank" rel="noreferrer">
                        개발자 문서
                      </a>
                    </>
                  )}
                </p>
              )}
              {c.status === "unsupported" && c.reasonKo && <p className="t-micro mt-2 text-ink-3">{c.reasonKo}</p>}
              {c.limitsKo && c.status !== "unsupported" && <p className="t-micro mt-2 text-ink-3">{c.limitsKo}</p>}
              {ls && (
                <p className="t-micro mt-2 text-ink-3" data-testid={`connect-lastsync-${c.id}`}>
                  마지막 동기화: {ls.fetched}개 읽음 · 새 항목 {ls.new}개 · 이미 있던 항목 {ls.duplicates}개
                </p>
              )}
              {c.account?.lastError && c.status !== "connected" && <p className="t-micro mt-2 text-ink-3">{c.account.lastError}</p>}
              {progress[c.id] && <p className="t-micro mt-2 text-ink-2">{progress[c.id]}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {canStart && c.authKind === "oauth" && (
                  <a className="btn btn-primary" href={`/api/connect/${c.id}/start`} data-testid={`connect-start-${c.id}`}>
                    {c.status === "ready" ? "연결하기" : "다시 연결"}
                  </a>
                )}
                {canStart && c.authKind === "picker" && (
                  <a className="btn btn-primary" href={`/api/connect/${c.id}/start`} data-testid={`connect-start-${c.id}`}>
                    Google 계정 연결
                  </a>
                )}
                {canStart && c.authKind === "musickit" && (
                  <button className="btn btn-primary" type="button" disabled={busy === c.id} onClick={connectAppleMusic} data-testid={`connect-start-${c.id}`}>
                    Apple Music 승인
                  </button>
                )}
                {connected && c.id === "pinterest" && <a className="btn btn-primary" href="/w/connect/pinterest">보드 열기</a>}
                {connected && c.id !== "pinterest" && c.authKind !== "picker" && (
                  <button className="btn btn-primary" type="button" disabled={busy === c.id} onClick={() => sync(c.id)} data-testid={`connect-sync-${c.id}`}>
                    {busy === c.id ? "동기화 중…" : "동기화"}
                  </button>
                )}
                {connected && c.authKind === "picker" && (
                  <button className="btn btn-primary" type="button" disabled={busy === c.id} onClick={pickPhotos} data-testid={`connect-sync-${c.id}`}>
                    {busy === c.id ? "기다리는 중…" : "사진 고르기"}
                  </button>
                )}
                {(connected || c.status === "expired" || c.status === "error") && (
                  <button className="btn" type="button" disabled={busy === c.id} onClick={() => disconnect(c.id)} data-testid={`connect-disconnect-${c.id}`}>
                    연결 해제
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
