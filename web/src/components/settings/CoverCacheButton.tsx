"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function CoverCacheButton() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const router = useRouter();
  async function run() {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/covers?retry=1", { method: "POST" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? res.statusText);
      setNote(`${j.cached} cached · ${j.skipped} already local or without a cover · ${j.failed} failed`);
      router.refresh();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button className="btn" type="button" onClick={run} disabled={busy} data-testid="cover-cache-run">
        {busy ? "Caching…" : "Cache covers now"}
      </button>
      {note && (
        <span className="t-small text-ink-2" role="status" data-testid="cover-cache-note">
          {note}
        </span>
      )}
    </div>
  );
}
