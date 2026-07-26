import { create } from "zustand";
import { persist } from "zustand/middleware";
import { safeJSONStorage } from "./safe-storage";

export type PanelId = string;
// `contract:${id}` | `state:${id}` | `read:${id}` | `write:${id}`
// | `endpoint:${id}` | "backend" | "endpoint-form"

export type PanelState = {
  id: PanelId;
  kind:
    | "contract"
    | "backend"
    | "state"
    | "read"
    | "write"
    | "endpoint"
    | "endpoint-form"
    | "activity"
    | "calldata-decoder"
    | "signature-debugger";
  contractId?: string;
  endpointId?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  open: boolean;
  minimized: boolean;
  /** Backend panel only — true renders it in the page grid, not floating. */
  docked?: boolean;
};

type PanelsStore = {
  panels: Record<PanelId, PanelState>;
  zTop: number;
  openPanel: (id: PanelId, init: Partial<PanelState>) => void;
  closePanel: (id: PanelId) => void;
  setMinimized: (id: PanelId, minimized: boolean) => void;
  bringToFront: (id: PanelId) => void;
  centerPanel: (id: PanelId) => void;
  setRect: (
    id: PanelId,
    rect: Partial<Pick<PanelState, "x" | "y" | "w" | "h">>
  ) => void;
  setBackendDocked: (docked: boolean) => void;
  /** Close the topmost (highest-z) open, non-minimized panel. */
  closeTopPanel: () => void;
};

const CASCADE_STEP = 36;

/**
 * Where a panel should appear when opened: centered in the CURRENT viewport
 * (panels are position:fixed), with a small diagonal cascade so stacked
 * pop-outs don't perfectly overlap, clamped fully on-screen. Recomputed on
 * every open so a panel never reappears off-screen — whether it was last
 * dragged near the top, or its coordinates were synced from a teammate's
 * larger monitor.
 */
function centeredRect(w: number, h: number, openCount: number) {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const cascade = (openCount % 6) * CASCADE_STEP;
  const x = (vw - w) / 2 + cascade;
  const y = (vh - h) / 2 + cascade;
  // Keep the title bar clear of the sticky header (~72px) and stay on-screen.
  return {
    x: Math.round(Math.min(Math.max(x, 16), Math.max(16, vw - w - 16))),
    y: Math.round(Math.min(Math.max(y, 72), Math.max(72, vh - h - 16))),
  };
}

export function panelNeedsRecentering(
  panel: Pick<PanelState, "x" | "y" | "w">,
  viewport: { width: number; height: number }
): boolean {
  const titleBarVisibleHorizontally = panel.x < viewport.width - 80 && panel.x + panel.w > 80;
  const titleBarVisibleVertically = panel.y >= 72 && panel.y <= viewport.height - 48;
  return !titleBarVisibleHorizontally || !titleBarVisibleVertically;
}

export const usePanelsStore = create<PanelsStore>()(
  persist(
    (set, get) => ({
      panels: {},
      zTop: 1,
      openPanel: (id, init) => {
        const { panels, zTop } = get();
        const existing = panels[id];
        const z = zTop + 1;

        // Already showing — just raise it, never teleport a visible panel.
        if (existing && existing.open && !existing.minimized) {
          set({ zTop: z, panels: { ...panels, [id]: { ...existing, z } } });
          return;
        }

        const w = init.w ?? existing?.w ?? 460;
        const h = init.h ?? existing?.h ?? 520;
        const openCount = Object.values(panels).filter(
          (p) => p.open && !p.minimized
        ).length;
        // A caller may pin an explicit corner (e.g. the activity drawer);
        // otherwise center in the viewport.
        const rect =
          init.x !== undefined && init.y !== undefined
            ? { x: init.x, y: init.y }
            : centeredRect(w, h, openCount);

        set({
          zTop: z,
          panels: {
            ...panels,
            [id]: existing
              ? { ...existing, ...init, ...rect, w, h, open: true, minimized: false, z }
              : {
                  id,
                  kind: "contract",
                  w,
                  h,
                  open: true,
                  minimized: false,
                  z,
                  ...init,
                  ...rect,
                },
          },
        });
      },
      closePanel: (id) =>
        set((s) => ({
          panels: s.panels[id]
            ? { ...s.panels, [id]: { ...s.panels[id], open: false } }
            : s.panels,
        })),
      setMinimized: (id, minimized) =>
        set((s) => ({
          panels: s.panels[id]
            ? { ...s.panels, [id]: { ...s.panels[id], minimized } }
            : s.panels,
        })),
      bringToFront: (id) => {
        const { panels, zTop } = get();
        const panel = panels[id];
        if (!panel || panel.z === zTop) return;
        // Keep z values small — overlay primitives sit at a fixed z above
        // panels, so panel z must stay bounded.
        if (zTop > 5000) {
          const ordered = Object.values(panels).sort((a, b) => a.z - b.z);
          const renormalized: Record<PanelId, PanelState> = {};
          ordered.forEach((p, i) => {
            renormalized[p.id] = { ...p, z: i + 1 };
          });
          renormalized[id] = { ...renormalized[id], z: ordered.length + 1 };
          set({ zTop: ordered.length + 1, panels: renormalized });
          return;
        }
        set({
          zTop: zTop + 1,
          panels: { ...panels, [id]: { ...panel, z: zTop + 1 } },
        });
      },
      centerPanel: (id) => {
        const { panels } = get();
        const panel = panels[id];
        if (!panel) return;
        const openCount = Object.values(panels).filter(
          (candidate) => candidate.open && !candidate.minimized && candidate.id !== id
        ).length;
        set({ panels: { ...panels, [id]: { ...panel, ...centeredRect(panel.w, panel.h, openCount) } } });
      },
      setRect: (id, rect) =>
        set((s) => ({
          panels: s.panels[id]
            ? { ...s.panels, [id]: { ...s.panels[id], ...rect } }
            : s.panels,
        })),
      setBackendDocked: (docked) => {
        const { panels, zTop } = get();
        const existing = panels.backend;
        const w = existing?.w ?? 440;
        const h = existing?.h ?? 620;
        // Anchor a freshly-floated backend panel to the right of the viewport;
        // recompute on every float so it can't reappear off-screen.
        const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
        const floatRect = !docked
          ? { x: Math.max(16, vw - w - 32), y: 96 }
          : {};
        set({
          zTop: zTop + 1,
          panels: {
            ...panels,
            backend: existing
              ? {
                  ...existing,
                  ...floatRect,
                  docked,
                  open: true,
                  minimized: false,
                  z: zTop + 1,
                }
              : {
                  id: "backend",
                  kind: "backend",
                  x: Math.max(16, vw - w - 32),
                  y: 96,
                  w,
                  h,
                  z: zTop + 1,
                  open: true,
                  minimized: false,
                  docked,
                },
          },
        });
      },
      closeTopPanel: () => {
        const { panels } = get();
        const top = Object.values(panels)
          .filter((p) => p.open && !p.minimized)
          .sort((a, b) => b.z - a.z)[0];
        if (top) {
          set((s) => ({
            panels: { ...s.panels, [top.id]: { ...s.panels[top.id], open: false } },
          }));
        }
      },
    }),
    { name: "ct-panels", storage: safeJSONStorage() }
  )
);

/** The backend panel's current placement (defaults to docked). */
export function useBackendPlacement() {
  const backend = usePanelsStore((s) => s.panels.backend);
  return {
    docked: backend?.docked ?? true,
    minimized: backend?.minimized ?? false,
  };
}
