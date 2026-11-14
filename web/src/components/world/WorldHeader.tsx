"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useT } from "@/components/shell/ShellContext";
import { VIEWS, viewLabel, viewPurpose, type ViewId } from "./views";

/**
 * One archive, four perspectives — typeset as the page's headline. The view names are the title: the current one in
 * ink, the others waiting in grey. Switching keeps the other query params (q, kind, focus, canvas).
 */
export function WorldHeader({ view, count }: { view: ViewId; count: number }) {
  const params = useSearchParams();
  const { t, locale } = useT();
  const href = (id: ViewId) => {
    const p = new URLSearchParams(params.toString());
    p.set("view", id);
    return `/w/world?${p.toString()}`;
  };
  return (
    <div className="sticky top-0 z-30 flex h-[var(--worldhead)] items-end border-b border-line bg-bg/95 backdrop-blur" data-testid="world-header">
      <h1 className="sr-only">{t("world.title")}</h1>
      <div className="flex w-full items-baseline gap-x-4 px-4 pb-3 md:gap-x-7 md:px-6 md:pb-3.5">
        <nav className="flex min-w-0 items-baseline gap-x-4 overflow-x-auto md:gap-x-7" aria-label={t("world.views.aria")} data-testid="view-switcher">
          {VIEWS.map((v) => (
            <Link
              key={v.id}
              href={href(v.id)}
              className={`t-view whitespace-nowrap transition-colors duration-150 ${view === v.id ? "text-ink" : "text-ink-3/45 hover:text-ink-2"}`}
              aria-current={view === v.id ? "page" : undefined}
              data-testid={`view-${v.id}`}
            >
              {viewLabel(locale, v.id)}
            </Link>
          ))}
        </nav>
        <p className="t-small ml-auto hidden whitespace-nowrap text-ink-3 lg:block">
          {viewPurpose(locale, view)}, {t("world.count", { n: count })}
        </p>
      </div>
    </div>
  );
}
