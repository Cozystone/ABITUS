import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { publicProfile } from "@/lib/profile";
import { Logo } from "@/components/brand/Logo";
import { ProfileWall } from "@/components/profile/ProfileWall";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const p = await publicProfile(decodeURIComponent((await params).handle));
  return p ? { title: `${p.name} (@${p.handle}) · ABITUS`, description: p.bio ?? undefined } : { title: "ABITUS" };
}

/** A public ABITUS page: only what its owner chose to show. No counts, no followers, no feed. */
export default async function PublicProfile({ params }: { params: Promise<{ handle: string }> }) {
  const p = await publicProfile(decodeURIComponent((await params).handle));
  if (!p) notFound();
  // covers are served through the public route, which only answers for items on this profile
  const items = p.items.map((e) => {
    const a = e.attributes as { text?: string; author?: string; isQuote?: boolean; width?: number; height?: number };
    return {
      id: e.id,
      kind: e.kind,
      title: e.title,
      subtitle: e.subtitle,
      description: e.description,
      year: e.year,
      tags: e.tags,
      createdAt: e.createdAt,
      attributes: { text: a.text, author: a.author, isQuote: a.isQuote, width: a.width, height: a.height },
      coverUrl: e.coverFileKey ? `/api/public/files/${p.handle}/${e.coverFileKey}` : e.coverUrl && !e.coverUrl.startsWith("/api/files/") ? e.coverUrl : null,
    };
  });
  return (
    <main className="mx-auto max-w-[1240px] px-4 py-6 md:px-8" data-testid="public-profile">
      <header className="flex items-center justify-between">
        <Link href="/" aria-label="ABITUS">
          <Logo size={22} withWord />
        </Link>
      </header>
      <section className="mt-12 md:mt-16">
        <h1 className="t-hero">{p.name}</h1>
        <p className="t-body mt-2 text-ink-3" data-testid="profile-handle">
          @{p.handle}
        </p>
        {p.bio && <p className="t-body mt-4 max-w-xl">{p.bio}</p>}
      </section>
      <section className="mt-10">
        <ProfileWall items={JSON.parse(JSON.stringify(items))} />
      </section>
    </main>
  );
}
