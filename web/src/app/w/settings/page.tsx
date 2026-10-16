import { requireUser } from "@/lib/auth";
import { aiStatus } from "@/lib/ai/providers";
import { dbDriverName } from "@/lib/db/client";
import { logoutAction } from "@/app/(auth)/actions";
import { CoverCacheButton } from "@/components/settings/CoverCacheButton";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requireUser();
  const ai = await aiStatus();
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 md:px-6" data-testid="settings">
      <h1 className="t-display">Settings & account</h1>
      <section className="card mt-6 p-4">
        <div className="label">Account</div>
        <p className="t-body mt-1">
          {user.displayName} · {user.email}
        </p>
        <form action={logoutAction} className="mt-3">
          <button className="btn" type="submit">
            Log out
          </button>
        </form>
      </section>
      <section className="card mt-4 p-4">
        <div className="label">Your data</div>
        <p className="t-small mt-1 text-ink-2">Private by default. Items can be excluded from AI analysis on their page. Export everything as JSON at any time.</p>
        <a className="btn mt-3" href="/api/export">
          Download archive (JSON)
        </a>
        <a className="btn ml-2 mt-3" href="/w/import">
          Import from other services
        </a>
      </section>
      <section className="card mt-4 p-4">
        <div className="label">Cover images</div>
        <p className="t-small mt-1 text-ink-2">New items copy their cover (album art, posters, page previews) into your archive so cards do not wait on other sites. Run this once for items saved before the cache existed.</p>
        <CoverCacheButton />
      </section>
      <section className="card mt-4 p-4">
        <div className="label">Engines</div>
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
