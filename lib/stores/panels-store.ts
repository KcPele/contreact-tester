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
  setRect: (
    id: PanelId,
    rect: Partial<Pick<PanelState, "x" | "y" | "w" | "h">>
  ) => void;
  setBackendDocked: (docked: boolean) => void;
  /** Close the topmost (highest-z) open, non-minimized panel. */
  closeTopPanel: () => void;
};

const CASCADE_STEP = 36;

export const usePanelsStore = create<PanelsStore>()(
  persist(
    (set, get) => ({
      panels: {},
      zTop: 1,
      openPanel: (id, init) => {
        const { panels, zTop } = get();
        const existing = panels[id];
        const openCount = Object.values(panels).filter((p) => p.open).length;
        const z = zTop + 1;
        set({
          zTop: z,
          panels: {
            ...panels,
            [id]: existing
              ? { ...existing, open: true, minimized: false, z }
              : {
                  id,
                  kind: "contract",
                  x: 120 + (openCount % 8) * CASCADE_STEP,
                  y: 110 + (openCount % 8) * CASCADE_STEP,
                  w: 460,
                  h: 520,
                  open: true,
                  minimized: false,
                  z,
                  ...init,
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
      setRect: (id, rect) =>
        set((s) => ({
          panels: s.panels[id]
            ? { ...s.panels, [id]: { ...s.panels[id], ...rect } }
            : s.panels,
        })),
      setBackendDocked: (docked) => {
        const { panels, zTop } = get();
        const existing = panels.backend;
        set({
          zTop: zTop + 1,
          panels: {
            ...panels,
            backend: existing
              ? { ...existing, docked, open: true, minimized: false, z: zTop + 1 }
              : {
                  id: "backend",
                  kind: "backend",
                  x: Math.max(80, window.innerWidth - 520),
                  y: 110,
                  w: 440,
                  h: 620,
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
