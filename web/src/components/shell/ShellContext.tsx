"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";

interface ShellState {
  panelEntityId: string | null;
  openPanel: (entityId: string) => void;
  closePanel: () => void;
  captureOpen: boolean;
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

export function ShellProvider({ children }: { children: React.ReactNode }) {
  const [panelEntityId, setPanelEntityId] = useState<string | null>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [capturePreset, setCapturePreset] = useState("");
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [revision, setRevision] = useState(0);
  const openPanel = useCallback((id: string) => setPanelEntityId(id), []);
  const closePanel = useCallback(() => setPanelEntityId(null), []);
  const openCapture = useCallback((preset = "") => {
    setCapturePreset(preset);
    setCaptureOpen(true);
  }, []);
  const closeCapture = useCallback(() => setCaptureOpen(false), []);
  const toggleRail = useCallback(() => setRailCollapsed((v) => !v), []);
  const bump = useCallback(() => setRevision((r) => r + 1), []);
  const value = useMemo(
    () => ({ panelEntityId, openPanel, closePanel, captureOpen, openCapture, closeCapture, capturePreset, railCollapsed, toggleRail, revision, bump }),
    [panelEntityId, openPanel, closePanel, captureOpen, openCapture, closeCapture, capturePreset, railCollapsed, toggleRail, revision, bump],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useShell(): ShellState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useShell outside ShellProvider");
  return v;
}
