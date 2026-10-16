"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import type { Entity } from "@/lib/db/schema";

export function EntityActions({ entity }: { entity: Entity }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [reaction, setReaction] = useState<"loved" | "liked" | "neutral" | "disliked">("liked");
  const [busy, setBusy] = useState(false);
  const [desc, setDesc] = useState(entity.description ?? "");
  const [editing, setEditing] = useState(false);

  async function logExperience(e: React.FormEvent) {
    e.preventDefault();
    if (!note.trim()) return;
    setBusy(true);
    await api("/api/experiences", { method: "POST", json: { entityId: entity.id, note, reaction } });
    setNote("");
    setBusy(false);
    router.refresh();
  }

  async function togglePrivacy() {
    await api(`/api/entities/${entity.id}`, { method: "PATCH", json: { privacy: entity.privacy === "excluded_from_ai" ? "private" : "excluded_from_ai" } });
    router.refresh();
  }

  async function saveDesc() {
    await api(`/api/entities/${entity.id}`, { method: "PATCH", json: { description: desc } });
    setEditing(false);
    router.refresh();
  }

  async function remove() {
    if (!confirm(`Delete “${entity.title}” from your archive? This also removes it from canvases and relations.`)) return;
    await api(`/api/entities/${entity.id}`, { method: "DELETE" });
    router.push("/w/world?view=gallery");
    router.refresh();
  }

  return (
    <div className="card p-4" data-testid="entity-actions">
      <form onSubmit={logExperience} className="flex flex-col gap-2">
        <span className="label">Log an experience</span>
        <textarea className="input min-h-[72px]" placeholder="What happened when you actually watched / listened / visited / used it?" value={note} onChange={(e) => setNote(e.target.value)} data-testid="experience-note" />
        <div className="flex flex-wrap items-center gap-2">
          {(["loved", "liked", "neutral", "disliked"] as const).map((r) => (
            <label key={r} className="flex items-center gap-1 text-xs">
              <input type="radio" name="reaction" checked={reaction === r} onChange={() => setReaction(r)} /> {r}
            </label>
          ))}
          <button className="btn btn-primary ml-auto" type="submit" disabled={busy || !note.trim()} data-testid="experience-submit">
            Save experience
          </button>
        </div>
      </form>
      <div className="mt-4 border-t border-line pt-3">
        <div className="flex items-center justify-between">
          <span className="label">Your note</span>
          {!editing && (
            <button className="btn btn-ghost" onClick={() => setEditing(true)}>
              Edit
            </button>
          )}
        </div>
        {editing ? (
          <div className="mt-1 flex flex-col gap-2">
            <textarea className="input min-h-[80px]" value={desc} onChange={(e) => setDesc(e.target.value)} />
            <div className="flex gap-2">
              <button className="btn btn-primary" onClick={saveDesc}>
                Save
              </button>
              <button className="btn btn-ghost" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-1 text-sm text-ink-2">{entity.description || "—"}</p>
        )}
      </div>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
        <button className="btn btn-ghost" onClick={togglePrivacy} data-testid="entity-privacy">
          {entity.privacy === "excluded_from_ai" ? "Include in AI analysis" : "Exclude from AI analysis"}
        </button>
        <button className="btn btn-ghost text-accent" onClick={remove} data-testid="entity-delete">
          Delete
        </button>
      </div>
    </div>
  );
}
