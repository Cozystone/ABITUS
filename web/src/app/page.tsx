import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect("/w/archive");
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-between px-6 py-10">
      <header className="flex items-center justify-between">
        <span className="serif text-xl">MOTIVE</span>
        <nav className="flex gap-3 text-sm">
          <Link className="btn btn-ghost" href="/login">
            Log in
          </Link>
          <Link className="btn btn-primary" href="/register">
            Start an archive
          </Link>
        </nav>
      </header>
      <section className="my-16 grid gap-10 md:grid-cols-[1.2fr_1fr]">
        <div>
          <h1 className="serif text-5xl leading-[1.05] md:text-7xl">
            Discover what <em className="italic">moves</em> you.
          </h1>
          <p className="mt-8 max-w-xl text-lg text-ink-2">
            Taste is not merely what you like. It is how you choose to live. MOTIVE is a personal taste operating system: capture anything,
            understand its context, connect it to what you already keep, and turn it into real choices.
          </p>
          <div className="mt-8 flex gap-3">
            <Link className="btn btn-primary" href="/register">
              Begin
            </Link>
            <Link className="btn btn-ghost" href="/login">
              I have an archive
            </Link>
          </div>
        </div>
        <ol className="card self-start p-6 text-sm leading-7">
          {["Capture", "Context", "Connect", "Discover", "Express", "Live", "Reflect"].map((s, i) => (
            <li key={s} className="flex items-baseline gap-4 border-b border-line py-1 last:border-0">
              <span className="label w-6">{String(i + 1).padStart(2, "0")}</span>
              <span className="serif text-lg">{s}</span>
            </li>
          ))}
        </ol>
      </section>
      <footer className="label">Private by default · No psychology tests · Your archive is yours</footer>
    </main>
  );
}
