"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/w/archive", label: "Archive" },
  { href: "/w/canvas", label: "Canvas" },
  { href: "/w/graph", label: "Connections" },
  { href: "/w/discover", label: "Discover" },
  { href: "/w/dashboard", label: "Dashboard" },
];

export function NavLinks() {
  const path = usePathname();
  return (
    <nav className="flex gap-1 text-sm" aria-label="Views">
      {LINKS.map((l) => {
        const active = path === l.href || path.startsWith(l.href + "/");
        return (
          <Link key={l.href} href={l.href} className={`rounded px-2.5 py-1 ${active ? "bg-ink text-paper" : "text-ink-2 hover:bg-paper-3"}`} aria-current={active ? "page" : undefined}>
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
