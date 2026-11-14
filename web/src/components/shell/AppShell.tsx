"use client";

/**
 * Global app shell (docs/DESIGN-SYSTEM.md §Layout): top bar · left rail · main · contextual right panel.
 * The rail collapses at < 1024 px and disappears below 768 px, where MobileNav takes over.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ShellProvider, useShell, useT } from "./ShellContext";
import { DetailPanel } from "./DetailPanel";
import { CaptureModal } from "@/components/capture/CaptureModal";
import { MobileNav } from "@/components/MobileNav";
import { Logo } from "@/components/brand/Logo";
import { LOCALE_COOKIE, type Locale } from "@/lib/i18n";

function Rail() {
  const path = usePathname();
  const { railCollapsed, toggleRail } = useShell();
  const { t } = useT();
  const NAV = [
    { href: "/w/home", label: t("nav.home"), hint: t("nav.home.hint") },
    { href: "/w/world", label: t("nav.world"), hint: t("nav.world.hint") },
    { href: "/w/discover", label: t("nav.discover"), hint: t("nav.discover.hint") },
    { href: "/w/studio", label: t("nav.studio"), hint: t("nav.studio.hint") },
  ];
  const MORE = [
    { href: "/w/import", label: t("nav.import") },
    { href: "/w/connect", label: t("nav.connect") },
    { href: "/w/settings", label: t("nav.settings") },
  ];
  const wide = railCollapsed ? "lg:hidden" : "hidden lg:inline";
  const narrow = railCollapsed ? "" : "lg:hidden";
  return (
    <aside className={`hidden shrink-0 flex-col border-r border-line bg-bg md:flex ${railCollapsed ? "w-16" : "w-16 lg:w-[var(--rail)]"}`} aria-label="Primary" data-testid="rail">
      {/* the index: four places, set large; the current one carries the only colour */}
      <nav className="flex flex-1 flex-col gap-0.5 px-3 pt-5 lg:px-5">
        {NAV.map((n) => {
          const active = path === n.href || path.startsWith(n.href + "/") || (n.href === "/w/world" && /^\/w\/(archive|canvas|graph|dashboard|entity)/.test(path));
          return (
            <Link
              key={n.href}
              href={n.href}
              className={`display flex items-center gap-2 rounded-[var(--r-1)] py-1.5 text-[16px] font-semibold leading-6 transition-colors duration-150 ${active ? "text-ink" : "text-ink-3 hover:text-ink"}`}
              aria-current={active ? "page" : undefined}
              aria-label={n.label}
              title={n.hint}
            >
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${active ? "bg-accent" : "bg-transparent"} ${narrow ? "hidden lg:block" : ""}`} aria-hidden />
              <span className={`truncate ${wide}`}>{n.label}</span>
              <span className={`mx-auto ${narrow}`} aria-hidden>
                {n.label.slice(0, 1)}
              </span>
            </Link>
          );
        })}
      </nav>
      <div className="flex flex-col gap-0.5 px-3 pb-4 lg:px-5">
        {MORE.map((n) => (
          <Link key={n.href} href={n.href} className={`rounded-[var(--r-1)] py-1 text-[13px] transition-colors duration-150 ${path.startsWith(n.href) ? "font-semibold text-ink" : "text-ink-3 hover:text-ink"}`} aria-label={n.label} title={n.label}>
            <span className={`pl-3.5 ${wide}`}>{n.label}</span>
            <span className={`block text-center ${narrow}`} aria-hidden>
              {n.label.slice(0, 1)}
            </span>
          </Link>
        ))}
        <button className="mt-1 hidden rounded-[var(--r-1)] py-1 pl-3.5 text-left text-[12px] text-ink-3 hover:text-ink lg:block" onClick={toggleRail} aria-pressed={railCollapsed}>
          {railCollapsed ? "»" : t("nav.collapse")}
        </button>
      </div>
    </aside>
  );
}

function LanguageToggle() {
  const { locale, t } = useT();
  const router = useRouter();
  const next: Locale = locale === "ko" ? "en" : "ko";
  return (
    <button
      className="hidden h-9 items-center rounded-full px-3 text-[13px] font-medium text-ink-3 hover:text-ink md:inline-flex"
      onClick={() => {
        document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
        router.refresh();
      }}
      aria-label={t("settings.language")}
      data-testid="lang-toggle"
    >
      {t("lang.switch")}
    </button>
  );
}

function TopBar({ displayName }: { displayName: string }) {
  const { openCapture } = useShell();
  const { t } = useT();
  const router = useRouter();
  const [q, setQ] = useState("");
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openCapture();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openCapture]);
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-bg px-3 md:px-5" data-testid="topbar">
      <Link href="/w/home" className="flex items-center pr-2" aria-label="ABITUS home">
        <Logo size={22} withWord />
      </Link>
      <form
        className="mx-auto hidden w-full max-w-md md:block"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          router.push(q.trim() ? `/w/search?q=${encodeURIComponent(q.trim())}` : "/w/world?view=gallery");
        }}
      >
        <input className="input h-9 min-h-0 rounded-full border-transparent bg-surface px-4" placeholder={t("search.placeholder")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("search.placeholder")} data-testid="global-search" />
      </form>
      <LanguageToggle />
      <button className="btn btn-accent ml-auto gap-1.5 pl-3 md:ml-0" onClick={() => openCapture()} data-testid="capture-open" title={t("capture.shortcut")}>
        <span className="text-[17px] leading-none" aria-hidden>
          +
        </span>
        {t("capture.button")}
      </button>
      <Link href="/w/settings" className="hidden h-9 w-9 items-center justify-center rounded-full bg-surface-2 text-[12px] font-semibold md:flex" aria-label={`${displayName} — settings`} title={displayName}>
        {displayName.slice(0, 1).toUpperCase()}
      </Link>
    </header>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const { panelEntityId } = useShell();
  return (
    <div className="flex min-h-0 flex-1">
      <Rail />
      <main className="min-w-0 flex-1 overflow-auto pb-20 md:pb-0" id="main">
        {children}
      </main>
      {panelEntityId && <DetailPanel key={panelEntityId} entityId={panelEntityId} />}
    </div>
  );
}

/** Mounted only while open so the modal's state starts fresh each time (no reset effects). */
function CaptureMount() {
  const { captureOpen, capturePreset } = useShell();
  return captureOpen ? <CaptureModal key={capturePreset} /> : null;
}

export function AppShell({ displayName, locale, children }: { displayName: string; locale: Locale; children: React.ReactNode }) {
  return (
    <ShellProvider locale={locale}>
      <div className="flex h-screen flex-col">
        <TopBar displayName={displayName} />
        <Frame>{children}</Frame>
        <CaptureMount />
        <MobileNav />
      </div>
    </ShellProvider>
  );
}
