"use client";
import Link from "next/link";

import { useShell, useT } from "@/components/shell/ShellContext";

export function HomeHero({ name, count, empty }: { name: string; count: number; empty: boolean }) {
  const { openCapture } = useShell();
  const { t } = useT();
  const hour = new Date().getHours();
  const greet = hour < 12 ? t("home.greet.morning", { name }) : hour < 18 ? t("home.greet.afternoon", { name }) : t("home.greet.evening", { name });
  return (
    <section className="flex flex-wrap items-end justify-between gap-6" data-testid="home-hero">
      <div className="max-w-3xl">
        <p className="eyebrow">{greet}</p>
        <h1 className="t-display mt-2">{empty ? t("home.title.empty") : t("home.title.count", { n: count })}</h1>
        <p className="t-body mt-3 max-w-xl text-ink-2">{empty ? t("home.lead.empty") : t("home.lead.count")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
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
