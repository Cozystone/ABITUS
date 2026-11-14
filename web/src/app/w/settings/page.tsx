import { requireUser } from "@/lib/auth";
import { aiStatus } from "@/lib/ai/providers";
import { dbDriverName } from "@/lib/db/client";
import { logoutAction } from "@/app/(auth)/actions";
import { CoverCacheButton } from "@/components/settings/CoverCacheButton";
import { ProfileSettings } from "@/components/profile/ProfileSettings";
import { getProfile } from "@/lib/profile";
import { setLocaleAction } from "@/app/actions/locale";
import { getLocale } from "@/lib/i18n-server";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requireUser();
  const ai = await aiStatus();
  const locale = await getLocale();
  const ko = locale === "ko";
  const prof = await getProfile(user.workspaceId);
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 md:px-6" data-testid="settings">
      <h1 className="t-display">{t(locale, "settings.title")}</h1>
      <section className="card mt-6 p-4">
        <div className="label">{t(locale, "settings.language")}</div>
        <form action={setLocaleAction} className="mt-2 flex gap-2">
          <input type="hidden" name="back" value="/w/settings" />
          <button className="chip" name="locale" value="ko" type="submit" aria-pressed={locale === "ko"} data-testid="locale-ko">한국어</button>
          <button className="chip" name="locale" value="en" type="submit" aria-pressed={locale === "en"} data-testid="locale-en">English</button>
        </form>
      </section>
      <section className="card mt-6 p-4">
        <div className="label">{ko ? "계정" : "Account"}</div>
        <p className="t-body mt-1">
          {user.displayName} · {user.email}
        </p>
        <form action={logoutAction} className="mt-3">
          <button className="btn" type="submit">
            {ko ? "로그아웃" : "Log out"}
          </button>
        </form>
      </section>
      <section className="card mt-4 p-4">
        <div className="t-h">ABITUS ID</div>
        <ProfileSettings initial={{ handle: prof.profile?.handle ?? "", bio: prof.profile?.bio ?? "", isPublic: prof.profile?.isPublic ?? false }} />
      </section>
      <section className="card mt-4 p-4">
        <div className="label">{ko ? "내 데이터" : "Your data"}</div>
        <a className="btn mt-3" href="/api/export">
          {ko ? "아카이브 내려받기 (JSON)" : "Download archive (JSON)"}
        </a>
        <a className="btn ml-2 mt-3" href="/w/connect">
          {ko ? "계정 · AI 연결" : "Connect accounts & AI"}
        </a>
        <a className="btn ml-2 mt-3" href="/w/import">
          {ko ? "다른 서비스에서 가져오기" : "Import from other services"}
        </a>
      </section>
      <section className="card mt-4 p-4">
        <div className="label">{ko ? "커버 이미지" : "Cover images"}</div>
        <CoverCacheButton />
      </section>
      <section className="card mt-4 p-4">
        <div className="label">{ko ? "엔진" : "Engines"}</div>
        <ul className="t-small mt-1 space-y-1 text-ink-2">
          <li>Database: {dbDriverName()}</li>
          <li>Interpretation model: {ai.text.provider === "none" ? "none (rules only)" : `${ai.text.provider} · ${ai.text.model}`}</li>
          <li>Embeddings: {ai.embeddings.provider === "none" ? "none" : `${ai.embeddings.provider} · ${ai.embeddings.model}`}</li>
          <li>Catalogues: Wikidata, MusicBrainz, OpenGraph/oEmbed{process.env.TMDB_API_KEY ? ", TMDB" : ""}</li>
        </ul>
      </section>
    </div>
  );
}
