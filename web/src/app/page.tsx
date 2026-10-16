import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

/** Landing — the brand in one screen: philosophy, tagline, campaign line, principle. No marketing noise. */
export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect("/w/home");
  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col px-5 py-6 md:px-8">
      <header className="flex items-center justify-between">
        <span className="text-[15px] font-semibold tracking-[0.12em]">MOTIVE</span>
        <nav className="flex gap-2">
          <Link className="btn btn-ghost" href="/login">
            Log in
          </Link>
          <Link className="btn btn-primary" href="/register">
            Start your world
          </Link>
        </nav>
      </header>
      <section className="my-auto grid gap-12 py-16 md:grid-cols-[1.3fr_1fr] md:items-end">
        <div>
          <p className="label">A life that feels like yours</p>
          <h1 className="mt-4 text-[44px] font-semibold leading-[1.02] tracking-[-0.02em] md:text-[72px]">
            Follow what
            <br />
            moves you.
          </h1>
          <p className="t-body mt-6 max-w-lg text-[16px] leading-7 text-ink-2">
            Keep the things that catch you — a link, a photo, a line, a record, a room. MOTIVE finds their context, shows how they connect, and turns taste into choices you actually make.
          </p>
          <p className="mt-8 text-[13px] text-ink-3">Less scrolling. More living.</p>
          <div className="mt-6 flex gap-2">
            <Link className="btn btn-primary" href="/register">
              Begin
            </Link>
            <Link className="btn" href="/login">
              I have a world
            </Link>
          </div>
        </div>
        <ul className="grid grid-cols-2 gap-2">
          {[
            ["Gallery", "What I collect"],
            ["Board", "How I connect things"],
            ["Constellation", "Why things connect"],
            ["Insights", "What I am discovering"],
          ].map(([t, d], i) => (
            <li key={t} className={`card p-4 ${i % 3 === 0 ? "translate-y-3" : ""}`}>
              <div className="label">0{i + 1}</div>
              <div className="t-h mt-2">{t}</div>
              <div className="t-small mt-1 text-ink-2">{d}</div>
            </li>
          ))}
        </ul>
      </section>
      <footer className="flex flex-wrap items-center justify-between gap-2">
        <span className="label">One archive. Multiple perspectives.</span>
        <span className="t-micro text-ink-3">Private by default · No personality tests · Your data is yours</span>
      </footer>
    </main>
  );
}
