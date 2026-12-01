"use client";
import Link from "next/link";

import { useT } from "@/components/shell/ShellContext";

export function HomeHero({ name, count }: { name: string; count: number }) {
  const { t, locale } = useT();
  const now = new Date();
  const date = now.toLocaleDateString(locale === "ko" ? "ko-KR" : "en-GB", { month: "long", day: "numeric", weekday: "long" });
  return (
    <section className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5" data-testid="home-hero">
      <div className="min-w-0">
        <p className="t-small font-medium text-ink-3" suppressHydrationWarning>
          {name} · {t("world.count", { n: count })}
        </p>
        <h1 className="display mt-1 text-[27px] font-semibold leading-tight md:text-[36px]" suppressHydrationWarning>
          {date}
        </h1>
      </div>
      <div className="flex flex-wrap gap-2 pb-1">
        <Link className="btn" href="/w/import" data-testid="home-import">
          {t("home.import")}
        </Link>
      </div>
    </section>
  );
}
