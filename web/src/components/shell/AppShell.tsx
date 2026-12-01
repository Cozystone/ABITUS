"use client";

/**
 * Global app shell (docs/DESIGN-SYSTEM.md §Layout): top bar · left rail · main with the assistant bar docked at its
 * bottom · contextual right panel.
 * The rail collapses at < 1024 px and disappears below 768 px, where MobileNav takes over.
 */
import { visualIntent } from "@/lib/visual-intent";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ShellProvider, useShell, useT } from "./ShellContext";
import { DetailPanel } from "./DetailPanel";
import { AssistantBar } from "@/components/assistant/AssistantBar";
import { MobileNav } from "@/components/MobileNav";
import { Logo } from "@/components/brand/Logo";
import { LOCALE_COOKIE, type Locale } from "@/lib/i18n";

function Rail() {
  const path = usePathname();
  const { railCollapsed, toggleRail } = useShell();
  const { t } = useT();
  const NAV = [
    { href: "/w/home", label: t("nav.home") },
    { href: "/w/world", label: t("nav.world") },
    { href: "/w/discover", label: t("nav.discover") },
    { href: "/w/studio", label: t("nav.studio") },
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

function TopBar({ displayName,workspaceId }: { displayName: string;workspaceId:string }) {
  const { openCapture } = useShell();
  const { t } = useT();
  const router = useRouter();
  const [focused,setFocused]=useState(false);
  const [recent,setRecent]=useState<string[]>([]);
  const storageKey="abitus.search."+workspaceId;
  useEffect(()=>{try{const value=JSON.parse(localStorage.getItem(storageKey)||"[]");if(Array.isArray(value))setRecent(value.filter(t=>typeof t==="string").slice(0,6));}catch{}},[storageKey]);
  function search(term:string){
    const clean=term.trim();setFocused(false);setQ(clean);
    if(clean){const next=[clean,...recent.filter(t=>t!==clean)].slice(0,6);setRecent(next);try{localStorage.setItem(storageKey,JSON.stringify(next));}catch{}}
    router.push(clean?"/w/search?q="+encodeURIComponent(clean):"/w/search");
  }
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
        <Logo size={20} withWord />
      </Link>
      <form
        className="relative z-50 mx-auto hidden w-full max-w-2xl md:block" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false);}} onKeyDown={e=>{if(e.key==="Escape")setFocused(false);}}
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          search(q);
        }}
      >
        <input className="input h-9 min-h-0 rounded-full border-transparent bg-surface px-4" placeholder={t("search.placeholder")} value={q} onFocus={()=>setFocused(true)} onChange={(e) => {setQ(e.target.value);setFocused(true);}} aria-label={t("search.placeholder")} data-testid="global-search" />
        {focused && <div className="absolute inset-x-0 top-full mt-2 rounded-xl border border-line bg-bg p-4 shadow-xl">
          {recent.length>0 && <><h2 className="mb-2 text-sm">최근 검색</h2><div className="mb-4 flex flex-wrap gap-2">{recent.map(t=><button className="chip" type="button" key={t} onClick={()=>search(t)}>{t}</button>)}</div></>}
          <h2 className="mb-2 text-sm">탐색 아이디어</h2><div className="grid grid-cols-2 gap-2">{(visualIntent(q).length?visualIntent(q):[["클래식 남성복","gentleman"],["콘크리트 건축","brutalism"],["재즈 클럽","jazz"],["일본 정원","zen garden"]]).map(([label,term])=><button type="button" key={term} className="chip text-left" onClick={()=>search(term)}>{label} ↗</button>)}</div></div>}
      </form>
      <LanguageToggle />
      <Link href="/w/settings" className="ml-auto hidden h-9 w-9 md:ml-0 items-center justify-center rounded-full bg-surface-2 text-[12px] font-semibold md:flex" aria-label={`${displayName} — settings`} title={displayName}>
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
      <div className="relative flex min-w-0 flex-1 flex-col">
        <main className="min-h-0 min-w-0 flex-1 overflow-auto pb-40 md:pb-28" id="main">
          {children}
        </main>
        <AssistantBar />
      </div>
      {panelEntityId && <DetailPanel key={panelEntityId} entityId={panelEntityId} />}
    </div>
  );
}

export function AppShell({ displayName,workspaceId, locale, children }: { workspaceId:string;displayName: string; locale: Locale; children: React.ReactNode }) {
  return (
    <ShellProvider workspaceId={workspaceId} locale={locale}>
      <div className="flex h-screen flex-col">
        <TopBar workspaceId={workspaceId} displayName={displayName} />
        <Frame>{children}</Frame>
        <MobileNav />
      </div>
    </ShellProvider>
  );
}
