"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/w/home", label: "Home" },
  { href: "/w/world", label: "World" },
  { href: "/m/capture", label: "Capture", primary: true },
  { href: "/w/discover", label: "Discover" },
  { href: "/w/studio", label: "Studio" },
];

/** Bottom tab bar for phones; the desktop rail is hidden below md. */
export function MobileNav() {
  const path = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Mobile views" data-testid="mobile-nav">
      {TABS.map((t) => {
        const active = path === t.href || path.startsWith(t.href + "/") || (t.href === "/w/world" && /^\/w\/(archive|canvas|graph|dashboard|entity)/.test(path));
        return (
          <Link key={t.href} href={t.href} className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-[11px] ${t.primary ? "" : active ? "text-ink" : "text-ink-3"}`} aria-current={active ? "page" : undefined} aria-label={t.label}>
            {t.primary ? <span className="flex h-10 w-10 items-center justify-center rounded-full bg-ink text-[22px] leading-none text-bg">+</span> : <span className={`h-1 w-1 rounded-full ${active ? "bg-accent" : "bg-transparent"}`} aria-hidden />}
            <span className={t.primary ? "sr-only" : ""}>{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
