"use client";
import Link from "next/link";

import { useShell, useT } from "@/components/shell/ShellContext";

/** The masthead: today's date set large, like the cover line of a daily. The archive count lives in the sentence under it. */
export function HomeHero({ name, count, empty }: { name: string; count: number; empty: boolean }) {
  const { openCapture } = useShell();
  const { t, locale } = useT();
  const now = new Date();
  const hour = now.getHours();
  const greet = hour < 12 ? t("home.greet.morning", { name }) : hour < 18 ? t("home.greet.afternoon", { name }) : t("home.greet.evening", { name });
  const date = now.toLocaleDateString(locale === "ko" ? "ko-KR" : "en-GB", { month: "long", day: "numeric", weekday: "long" });
  return (
    <section className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5" data-testid="home-hero">
      <div className="min-w-0">
        <p className="t-small font-medium text-ink-3" suppressHydrationWarning>
          {greet}
        </p>
        <h1 className="t-hero mt-2" suppressHydrationWarning>
          {empty ? t("home.title.empty") : date}
        </h1>
        <p className="t-body mt-3 text-ink-2">{empty ? t("home.lead.empty") : t("home.title.count", { n: count })}</p>
      </div>
      <div className="flex flex-wrap gap-2 pb-1">
        <button className="btn btn-primary" onClick={() => openCapture()} data-testid="home-capture">
          {t("home.capture")}
        </button>
        <Link className="btn" href="/w/import" data-testid="home-import">
          {t("home.import")}
        </Link>
      </div>
    </section>
  );
}
