import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getLocale } from "@/lib/i18n-server";
import { getDb, schema } from "@/lib/db/client";
import { eq, desc } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * Studio — where taste becomes things. Honest scope: what works today is listed as working; everything else is a
 * labelled plan with no fake buttons.
 */
export default async function StudioPage() {
  const user = await requireUser();
  const db = await getDb();
  const canvases = await db.select().from(schema.canvasDocuments).where(eq(schema.canvasDocuments.workspaceId, user.workspaceId)).orderBy(desc(schema.canvasDocuments.updatedAt));
  const locale = await getLocale();
  const ko = locale === "ko";
  const TOOLS = [
    { title: ko ? "리서치 보드" : "Research board", status: "available", text: ko ? "무한 보드에 출처, 프레임, 메모, 연결을 배치해요. 지금은 보드 자체가 결과물이에요." : "Arrange sources, frames, notes and connections on an infinite board. Export is the board itself for now.", href: "/w/world?view=board" },
    { title: ko ? "데이터 내보내기" : "Data export", status: "available", text: ko ? "아카이브 전체를 JSON으로 — 항목, 출처, 관계, 보드, 경험." : "Download your whole archive as JSON — entities, sources, relations, canvases, experiences.", href: "/api/export" },
    { title: ko ? "가져오기" : "Import", status: "available", text: ko ? "브라우저 북마크, Letterboxd 내보내기, Spotify 데이터 패키지, 일반 목록을 가져와요. 모든 항목에 출처가 남아요." : "Bring in browser bookmarks, a Letterboxd export, a Spotify data package or a plain list; every item keeps its source.", href: "/w/import" },
    { title: ko ? "계정 연결" : "Connected accounts", status: "available", text: ko ? "Spotify, YouTube, Pinterest, Apple Music, Google Photos — 공식 API로 연결해 가져와요. 현재 상태를 그대로 보여줘요." : "Spotify, YouTube, Pinterest, Apple Music, Google Photos through official APIs; real status shown.", href: "/w/connect" },
    { title: ko ? "에디토리얼 보드" : "Editorial board", status: "planned", text: ko ? "보드 선택에서 만드는 고정 페이지 레이아웃. 이미지·PDF로 내보내기." : "A fixed-page layout generated from a board selection, exportable as an image or PDF." },
    { title: ko ? "취향 초상" : "Taste Portrait", status: "planned", text: ko ? "내가 모은 것으로 만드는 이미지나 콜라주. 이미지 모델과 비용 계획이 먼저예요." : "An image or collage built from what you keep. Needs an image model and a cost plan before it ships." },
    { title: ko ? "취향 번역" : "Taste Translation", status: "planned", text: ko ? "좋아하는 것을 선택으로: 주말, 방, 읽을 목록 — 이유와 함께." : "Turn what you like into choices: a weekend, a room, a reading list — with reasons." },
    { title: ko ? "문화 리서치" : "Cultural research", status: "planned", text: ko ? "사조, 만든 사람, 소재에 대한 깊은 자료집. 내 아카이브에서 바깥으로." : "Deep-dive dossiers on a movement, a maker or a material, built from your archive outward." },
    { title: ko ? "이미지 · 영상 생성" : "Image / video generation", status: "planned", text: ko ? "제공자 비용을 명시하고, 생성된 결과물마다 정직한 표시가 붙을 때만." : "Only with explicit provider cost and an honest label on every generated artefact." },
    { title: ko ? "라이프 디자인" : "Life design", status: "planned", text: ko ? "내가 고른 작은 실험들. 실제로 한 것으로 기록돼요." : "Small experiments you choose, tracked by what you actually did." },
  ] as const;
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 md:px-6" data-testid="studio">
      <h1 className="t-display">{ko ? "스튜디오" : "Studio"}</h1>
      <p className="t-body mt-2 max-w-xl text-ink-2">{ko ? "취향을 결과물로. 지금 동작하는 도구는 네 가지, 나머지는 방향을 보여주려고 적어둔 것이지 누르라고 둔 게 아니에요." : "Turn taste into things. Four tools work today; the rest are listed so you know where this goes, not to be clicked."}</p>
      {canvases.length > 0 && (
        <section className="mt-6">
          <div className="label mb-2">{ko ? "내 보드" : "Your boards"}</div>
          <ul className="flex flex-wrap gap-2">
            {canvases.map((c) => (
              <li key={c.id}>
                <Link href={`/w/world?view=board&canvas=${c.id}`} className="btn">
                  {c.name} <span className="text-ink-3">{new Date(c.updatedAt).toLocaleDateString()}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ul className="mt-6 grid gap-3 sm:grid-cols-2">
        {TOOLS.map((t) => (
          <li key={t.title} className={`card p-4 ${t.status === "planned" ? "opacity-80" : ""}`} data-status={t.status}>
            <div className="flex items-center gap-2">
              <h2 className="t-h">{t.title}</h2>
              <span className={`label rounded px-1.5 py-0.5 ${t.status === "available" ? "bg-ink text-bg" : "bg-surface-2"}`}>{t.status === "available" ? (ko ? "동작" : "works") : ko ? "계획" : "planned"}</span>
            </div>
            <p className="t-small mt-1 text-ink-2">{t.text}</p>
            {"href" in t && (
              <Link href={t.href} className="btn mt-3" prefetch={false}>
                {ko ? "열기" : "Open"}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
