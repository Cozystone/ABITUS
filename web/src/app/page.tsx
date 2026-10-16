import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getLocale } from "@/lib/i18n-server";
import { t } from "@/lib/i18n";
import { SAMPLE_ENTITIES } from "@/lib/samples";

/** Landing — the brand in one screen, with a glimpse of a real-looking world (sample items, legally sourced media). */
export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect("/w/home");
  const locale = await getLocale();
  const ko = locale === "ko";
  const pics = SAMPLE_ENTITIES.filter((e) => e.coverUrl).slice(0, 6);
  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col px-5 py-6 md:px-8">
      <header className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-[15px] font-bold tracking-[0.14em]">
          <span className="h-2.5 w-2.5 rounded-full bg-accent" aria-hidden />
          MOTIVE
        </span>
        <nav className="flex gap-2">
          <Link className="btn btn-ghost" href="/login">
            {t(locale, "landing.login")}
          </Link>
          <Link className="btn btn-primary" href="/register">
            {t(locale, "landing.start")}
          </Link>
        </nav>
      </header>
      <section className="my-auto grid gap-12 py-14 md:grid-cols-[1.15fr_1fr] md:items-center">
        <div>
          <p className="eyebrow">{ko ? "느좋은 쌓이는 거야." : t(locale, "brand.philosophy")}</p>
          <h1 className="t-hero mt-4">
            {ko ? (
              <>
                마음이 움직이는 것을
                <br />
                따라가세요.
              </>
            ) : (
              <>
                Follow what
                <br />
                moves you.
              </>
            )}
          </h1>
          <p className="mt-6 max-w-lg text-[16px] leading-7 text-ink-2">
            {ko
              ? "그냥 보내. 알아서 쌓이고 연결되니까. 링크, 사진, 문장, 음반, 공간 — 마음에 걸린 것을 담으면 MOTIVE가 맥락을 찾고, 연결을 보여주고, 취향을 실제 선택으로 바꿔요."
              : "Keep the things that catch you — a link, a photo, a line, a record, a room. MOTIVE finds their context, shows how they connect, and turns taste into choices you actually make."}
          </p>
          <p className="mt-8 text-[13px] font-medium text-ink-3">{t(locale, "brand.campaign")}</p>
          <div className="mt-6 flex gap-2">
            <Link className="btn btn-primary" href="/register">
              {ko ? "내 세계 만들기" : "Begin"}
            </Link>
            <Link className="btn" href="/login">
              {ko ? "이미 세계가 있어요" : "I have a world"}
            </Link>
          </div>
        </div>
        <ul className="grid grid-cols-3 gap-2" aria-label="sample world">
          {pics.map((e, i) => (
            <li key={e.id} className={`overflow-hidden rounded-[var(--r-2)] bg-surface ${i === 0 ? "col-span-2 row-span-2" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={e.coverUrl!} alt={e.title} className="h-full w-full object-cover" loading={i < 3 ? "eager" : "lazy"} />
            </li>
          ))}
        </ul>
      </section>
      <footer className="flex flex-wrap items-center justify-between gap-2">
        <span className="label">{t(locale, "brand.principle")}</span>
        <span className="t-micro text-ink-3">{ko ? "기본은 비공개 · 심리테스트 없음 · 내 데이터는 내 것" : "Private by default · No personality tests · Your data is yours"}</span>
      </footer>
    </main>
  );
}
