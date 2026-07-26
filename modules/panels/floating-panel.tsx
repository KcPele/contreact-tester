"use client";

import { useEffect, type ReactNode } from "react";
import { Rnd } from "react-rnd";
import { Minus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  panelNeedsRecentering,
  usePanelsStore,
  type PanelState,
} from "@/lib/stores/panels-store";
import { PanelIdContext } from "./panel-context";

/**
 * Window shell: wrap any content to get a draggable (title bar), resizable,
 * minimizable, closable floating panel with click-to-front z ordering.
 */
export function FloatingPanel({
  panel,
  title,
  titleExtra,
  headerActions,
  onClose,
  children,
}: {
  panel: PanelState;
  title: string;
  titleExtra?: ReactNode;
  headerActions?: ReactNode;
  /** Extra cleanup when the panel is closed via its X button. */
  onClose?: () => void;
  children: ReactNode;
}) {
  const setRect = usePanelsStore((s) => s.setRect);
  const setMinimized = usePanelsStore((s) => s.setMinimized);
  const closePanel = usePanelsStore((s) => s.closePanel);
  const bringToFront = usePanelsStore((s) => s.bringToFront);
  const centerPanel = usePanelsStore((s) => s.centerPanel);

  useEffect(() => {
    if (panelNeedsRecentering(panel, { width: window.innerWidth, height: window.innerHeight })) {
      centerPanel(panel.id);
    }
  }, [centerPanel, panel, panel.id]);

  if (!panel.open || panel.minimized) return null;

  // PanelHost provides a fixed, viewport-sized offset parent. Keeping Rnd
  // absolute inside it avoids react-rnd subtracting the document scroll from
  // controlled coordinates during mount. Clamp back into view on release.
  const clamp = (x: number, y: number, w: number, h: number) => ({
    x: Math.min(Math.max(x, 16), Math.max(16, window.innerWidth - w - 16)),
    y: Math.min(Math.max(y, 72), Math.max(72, window.innerHeight - h - 16)),
  });

  return (
    <Rnd
      position={{ x: panel.x, y: panel.y }}
      size={{ width: panel.w, height: panel.h }}
      onDragStop={(_e, d) =>
        setRect(panel.id, clamp(d.x, d.y, panel.w, panel.h))
      }
      onResizeStop={(_e, _dir, ref, _delta, position) =>
        setRect(panel.id, {
          w: ref.offsetWidth,
          h: ref.offsetHeight,
          ...clamp(position.x, position.y, ref.offsetWidth, ref.offsetHeight),
        })
      }
      minWidth={380}
      minHeight={240}
      maxWidth="calc(100vw - 2rem)"
      maxHeight="calc(100dvh - 5.5rem)"
      dragHandleClassName="ct-panel-handle"
      cancel="button, input, textarea, select, [data-no-drag]"
      style={{
        position: "absolute",
        pointerEvents: "auto",
        zIndex: 100 + panel.z,
      }}
      onMouseDownCapture={() => bringToFront(panel.id)}
    >
      <PanelIdContext.Provider value={panel.id}>
        <div className="flex h-full w-full flex-col overflow-hidden rounded-xl border bg-card shadow-lg">
          <div className="ct-panel-handle flex shrink-0 cursor-grab items-center justify-between gap-2 border-b bg-sidebar px-3 py-2 select-none">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate font-heading text-sm font-semibold">
                {title}
              </span>
              {titleExtra}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {headerActions}
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`Minimize ${title}`}
                className="text-muted-foreground"
                onClick={() => setMinimized(panel.id, true)}
              >
                <Minus />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`Close ${title}`}
                className="text-muted-foreground hover:text-destructive"
                onClick={() => {
                  closePanel(panel.id);
                  onClose?.();
                }}
              >
                <X />
              </Button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-4">{children}</div>
        </div>
      </PanelIdContext.Provider>
    </Rnd>
  );
}
