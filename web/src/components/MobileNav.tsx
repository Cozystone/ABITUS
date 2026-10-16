"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/w/archive", label: "Archive" },
  { href: "/w/canvas", label: "Canvas" },
  { href: "/m/capture", label: "Capture", primary: true },
  { href: "/w/graph", label: "Links" },
  { href: "/w/discover", label: "Discover" },
];

/** Bottom tab bar for phones; the desktop header nav is hidden below md. */
export function MobileNav() {
  const path = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Mobile views" data-testid="mobile-nav">
      {TABS.map((t) => {
        const active = path === t.href || path.startsWith(t.href + "/");
        return (
          <Link key={t.href} href={t.href} className={`flex flex-col items-center justify-center py-2 text-[11px] ${t.primary ? "" : active ? "text-ink" : "text-ink-3"}`} aria-current={active ? "page" : undefined}>
            {t.primary ? <span className="serif flex h-9 w-9 items-center justify-center rounded-full bg-ink text-xl leading-none text-paper">+</span> : <span className={`mb-0.5 h-1 w-1 rounded-full ${active ? "bg-accent" : "bg-transparent"}`} />}
            <span className={t.primary ? "sr-only" : ""}>{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
