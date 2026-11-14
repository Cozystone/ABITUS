"use client";

import { useState } from "react";
import { useT } from "@/components/shell/ShellContext";

export function ProfileSettings({ initial }: { initial: { handle: string; bio: string; isPublic: boolean } }) {
  const { locale } = useT();
  const ko = locale === "ko";
  const [handle, setHandle] = useState(initial.handle);
  const [bio, setBio] = useState(initial.bio);
  const [isPublic, setIsPublic] = useState(initial.isPublic);
  const [state, setState] = useState<string>("idle");
  const problems: Record<string, string> = ko
    ? { format: "영문 소문자, 숫자, _ . 3~24자", reserved: "쓸 수 없는 이름이에요", taken: "이미 쓰이고 있어요" }
    : { format: "3 to 24 lowercase letters, digits, _ or .", reserved: "That name is reserved", taken: "Already taken" };

  async function save(next = isPublic) {
    setState("saving");
    const res = await fetch("/api/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ handle, bio: bio || null, isPublic: next }) });
    if (res.ok) setState("saved");
    else setState((await res.json().catch(() => ({ error: "format" }))).error ?? "format");
  }

  return (
    <div className="mt-3 space-y-3" data-testid="profile-settings">
      <div className="flex items-center gap-2">
        <span className="t-h text-ink-3">@</span>
        <input className="input max-w-[240px]" value={handle} onChange={(e) => setHandle(e.target.value.toLowerCase())} placeholder="id" aria-label="ABITUS ID" data-testid="profile-handle-input" />
        <button className="btn btn-primary" onClick={() => save()} disabled={!handle || state === "saving"} data-testid="profile-save">
          {ko ? "저장" : "Save"}
        </button>
      </div>
      <input className="input" value={bio} onChange={(e) => setBio(e.target.value)} placeholder={ko ? "한 줄" : "One line"} maxLength={160} aria-label={ko ? "소개" : "Bio"} />
      <label className="flex items-center gap-2 text-[14px]">
        <input
          type="checkbox"
          checked={isPublic}
          onChange={(e) => {
            setIsPublic(e.target.checked);
            if (handle) void save(e.target.checked);
          }}
          data-testid="profile-public"
        />
        {ko ? "공개" : "Public"}
        {isPublic && handle && state !== "format" && (
          <a className="ml-2 text-ink-2 underline underline-offset-4" href={`/@${handle}`} target="_blank" rel="noreferrer" data-testid="profile-link">
            @{handle}
          </a>
        )}
      </label>
      {state !== "idle" && state !== "saving" && (
        <p className={`t-small ${state === "saved" ? "text-ink-3" : "text-accent"}`} role="status" data-testid="profile-state">
          {state === "saved" ? (ko ? "저장됨" : "Saved") : (problems[state] ?? state)}
        </p>
      )}
    </div>
  );
}
