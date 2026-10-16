"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/components/shell/ShellContext";

/** Bottom tab bar for phones; the desktop rail is hidden below md. */
export function MobileNav() {
  const path = usePathname();
  const { t } = useT();
  const TABS = [
    { href: "/w/home", label: t("nav.home") },
    { href: "/w/world", label: t("nav.mobile.world") },
    { href: "/m/capture", label: t("nav.mobile.capture"), primary: true },
    { href: "/w/discover", label: t("nav.discover") },
    { href: "/w/studio", label: t("nav.studio") },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Mobile views" data-testid="mobile-nav">
      {TABS.map((tab) => {
        const active = path === tab.href || path.startsWith(tab.href + "/") || (tab.href === "/w/world" && /^\/w\/(archive|canvas|graph|dashboard|entity)/.test(path));
        return (
          <Link key={tab.href} href={tab.href} className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-[11px] ${tab.primary ? "" : active ? "text-ink" : "text-ink-3"}`} aria-current={active ? "page" : undefined} aria-label={tab.label}>
            {tab.primary ? <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-[22px] leading-none text-[var(--accent-ink)] shadow-[var(--shadow-1)]">+</span> : <span className={`h-1 w-1 rounded-full ${active ? "bg-accent" : "bg-transparent"}`} aria-hidden />}
            <span className={tab.primary ? "sr-only" : ""}>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
