"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { VIEWS, type ViewId } from "./views";

/** Sticky sub-header: one archive, four perspectives. Switching keeps the other query params (q, kind, focus, canvas). */
export function WorldHeader({ view, count }: { view: ViewId; count: number }) {
  const params = useSearchParams();
  const href = (id: ViewId) => {
    const p = new URLSearchParams(params.toString());
    p.set("view", id);
    return `/w/world?${p.toString()}`;
  };
  const current = VIEWS.find((v) => v.id === view)!;
  return (
    <div className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur" data-testid="world-header">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2 px-4 pb-0 pt-4 md:px-6">
        <div className="mr-auto">
          <h1 className="t-title">My World</h1>
          <p className="t-micro text-ink-3">
            {current.purpose} · {count} thing{count === 1 ? "" : "s"}
          </p>
        </div>
        <nav className="-mb-px flex gap-1 overflow-x-auto" aria-label="Views of your world" data-testid="view-switcher">
          {VIEWS.map((v) => (
            <Link
              key={v.id}
              href={href(v.id)}
              className={`whitespace-nowrap border-b-2 px-3 py-2 text-[14px] transition-colors duration-150 ${view === v.id ? "border-ink font-medium text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
              aria-current={view === v.id ? "page" : undefined}
              data-testid={`view-${v.id}`}
            >
              {v.label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
