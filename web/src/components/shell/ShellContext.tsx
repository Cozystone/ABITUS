"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { DEFAULT_LOCALE, t as translate, kindLabel, type Key, type Locale } from "@/lib/i18n";

interface ShellState {
  workspaceId:string;
  locale: Locale;
  panelEntityId: string | null;
  openPanel: (entityId: string) => void;
  closePanel: () => void;
  /** the assistant's conversation is unfolded */
  captureOpen: boolean;
  /** bumped on every request to put the cursor in the assistant bar */
  captureTick: number;
  openCapture: (preset?: string) => void;
  closeCapture: () => void;
  capturePreset: string;
  railCollapsed: boolean;
  toggleRail: () => void;
  /** Bumped whenever something was saved so views can refetch without a full reload. */
  revision: number;
  bump: () => void;
}

const Ctx = createContext<ShellState | null>(null);

export function ShellProvider({ children, workspaceId, locale = DEFAULT_LOCALE }: { children: React.ReactNode; workspaceId:string; locale?: Locale }) {
  const [panelEntityId, setPanelEntityId] = useState<string | null>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [capturePreset, setCapturePreset] = useState("");
  const [captureTick, setCaptureTick] = useState(0);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [revision, setRevision] = useState(0);
  const openPanel = useCallback((id: string) => setPanelEntityId(id), []);
  const closePanel = useCallback(() => setPanelEntityId(null), []);
  const openCapture = useCallback((preset = "") => {
    setCapturePreset(preset);
    setCaptureOpen(true);
    setCaptureTick((n) => n + 1);
  }, []);
  const closeCapture = useCallback(() => setCaptureOpen(false), []);
  const toggleRail = useCallback(() => setRailCollapsed((v) => !v), []);
  const bump = useCallback(() => setRevision((r) => r + 1), []);
  const value = useMemo(
    () => ({ workspaceId,locale, panelEntityId, openPanel, closePanel, captureOpen, captureTick, openCapture, closeCapture, capturePreset, railCollapsed, toggleRail, revision, bump }),
    [workspaceId,locale, panelEntityId, openPanel, closePanel, captureOpen, captureTick, openCapture, closeCapture, capturePreset, railCollapsed, toggleRail, revision, bump],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useShell(): ShellState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useShell outside ShellProvider");
  return v;
}

/** Translation helpers for client components inside the shell; outside the shell they fall back to the default locale. */
export function useT() {
  const v = useContext(Ctx);
  const locale = v?.locale ?? DEFAULT_LOCALE;
  const t = useCallback((key: Key, vars?: Record<string, string | number>) => translate(locale, key, vars), [locale]);
  const kind = useCallback((k: string) => kindLabel(locale, k), [locale]);
  return { t, locale, kind };
}
