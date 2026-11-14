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
    { href: "/w/discover", label: t("nav.discover") },
    { href: "/w/studio", label: t("nav.studio") },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Mobile views" data-testid="mobile-nav">
      {TABS.map((tab) => {
        const active = path === tab.href || path.startsWith(tab.href + "/") || (tab.href === "/w/world" && /^\/w\/(archive|canvas|graph|dashboard|entity)/.test(path));
        return (
          <Link key={tab.href} href={tab.href} className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-[11px] ${active ? "text-ink" : "text-ink-3"}`} aria-current={active ? "page" : undefined} aria-label={tab.label}>
            <span className={`h-1 w-1 rounded-full ${active ? "bg-accent" : "bg-transparent"}`} aria-hidden />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
