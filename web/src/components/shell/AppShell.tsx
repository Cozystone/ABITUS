"use client";

/**
 * Global app shell (docs/DESIGN-SYSTEM.md §Layout): top bar · left rail · main · contextual right panel.
 * The rail collapses at < 1024 px and disappears below 768 px, where MobileNav takes over.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ShellProvider, useShell } from "./ShellContext";
import { DetailPanel } from "./DetailPanel";
import { CaptureModal } from "@/components/capture/CaptureModal";
import { MobileNav } from "@/components/MobileNav";

const NAV = [
  { href: "/w/home", label: "Home", hint: "What is new in your archive" },
  { href: "/w/world", label: "My World", hint: "Gallery · Board · Constellation · Insights" },
  { href: "/w/discover", label: "Discover", hint: "Adjacent · Cross-domain · Serendipity" },
  { href: "/w/studio", label: "Studio", hint: "Turn taste into things" },
];

function Rail() {
  const path = usePathname();
  const { railCollapsed, toggleRail } = useShell();
  return (
    <aside
      className={`hidden shrink-0 flex-col border-r border-line bg-bg transition-[width] duration-200 md:flex ${railCollapsed ? "w-16" : "w-16 lg:w-[220px]"}`}
      style={{ transitionTimingFunction: "var(--ease)" }}
      aria-label="Primary"
      data-testid="rail"
    >
      <nav className="flex flex-1 flex-col gap-1 p-3">
        {NAV.map((n) => {
          const active = path === n.href || path.startsWith(n.href + "/") || (n.href === "/w/world" && /^\/w\/(archive|canvas|graph|dashboard|entity)/.test(path));
          return (
            <Link
              key={n.href}
              href={n.href}
              className={`group flex items-center gap-3 rounded-[var(--r-1)] px-3 py-2 text-[14px] transition-colors duration-150 ${active ? "bg-surface-2 text-ink" : "text-ink-2 hover:bg-surface hover:text-ink"}`}
              aria-current={active ? "page" : undefined}
              title={n.hint}
            >
              <span className={`h-2 w-2 shrink-0 rounded-full ${active ? "bg-accent" : "bg-line group-hover:bg-ink-3"}`} aria-hidden />
              <span className={`truncate ${railCollapsed ? "lg:hidden" : "hidden lg:inline"}`}>{n.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="flex flex-col gap-1 p-3">
        <Link href="/w/settings" className="rounded-[var(--r-1)] px-3 py-2 text-[13px] text-ink-3 hover:bg-surface hover:text-ink">
          <span className={railCollapsed ? "lg:hidden" : "hidden lg:inline"}>Settings & account</span>
          <span className={railCollapsed ? "" : "lg:hidden"} aria-label="Settings">
            ⚙
          </span>
        </Link>
        <button className="hidden rounded-[var(--r-1)] px-3 py-2 text-left text-[12px] text-ink-3 hover:bg-surface lg:block" onClick={toggleRail} aria-pressed={railCollapsed}>
          {railCollapsed ? "→" : "← Collapse"}
        </button>
      </div>
    </aside>
  );
}

function TopBar({ displayName }: { displayName: string }) {
  const { openCapture } = useShell();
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
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-bg px-3 md:px-4" data-testid="topbar">
      <Link href="/w/home" className="px-1 text-[15px] font-semibold tracking-[0.12em]" aria-label="MOTIVE home">
        MOTIVE
      </Link>
      <form
        className="mx-auto hidden w-full max-w-md md:block"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          router.push(`/w/world?view=gallery${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ""}`);
        }}
      >
        <input className="input h-9 bg-surface" placeholder="Search your world" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search your world" data-testid="global-search" />
      </form>
      <button className="btn btn-primary ml-auto" onClick={() => openCapture()} data-testid="capture-open" title="⌘K / Ctrl+K">
        Capture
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

export function AppShell({ displayName, children }: { displayName: string; children: React.ReactNode }) {
  return (
    <ShellProvider>
      <div className="flex h-screen flex-col">
        <TopBar displayName={displayName} />
        <Frame>{children}</Frame>
        <CaptureMount />
        <MobileNav />
      </div>
    </ShellProvider>
  );
}
