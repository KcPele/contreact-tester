"use client";

import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Rnd } from "react-rnd";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Ephemeral draggable/resizable panel with local state — for transient UI
 * (forms, pickers) that shouldn't persist in the panels store.
 */
export function LocalPanel({
  title,
  onClose,
  defaultWidth = 460,
  defaultHeight = 520,
  children,
}: {
  title: string;
  onClose: () => void;
  defaultWidth?: number;
  defaultHeight?: number;
  children: ReactNode;
}) {
  const [rect, setRect] = useState(() => ({
    x: Math.max(40, window.innerWidth / 2 - defaultWidth / 2),
    y: Math.max(40, window.innerHeight / 2 - defaultHeight / 2 - 40),
    w: defaultWidth,
    h: defaultHeight,
  }));

  // Portal to <body>: ancestors with transforms (react-rnd panels) or
  // overflow clipping would otherwise trap or hide this panel.
  return createPortal(
    <Rnd
      position={{ x: rect.x, y: rect.y }}
      size={{ width: rect.w, height: rect.h }}
      onDragStop={(_e, d) => setRect((r) => ({ ...r, x: d.x, y: d.y }))}
      onResizeStop={(_e, _dir, ref, _delta, position) =>
        setRect({
          w: ref.offsetWidth,
          h: ref.offsetHeight,
          x: position.x,
          y: position.y,
        })
      }
      minWidth={380}
      minHeight={280}
      bounds="window"
      dragHandleClassName="ct-panel-handle"
      cancel="button, input, textarea, select, [data-no-drag]"
      style={{ position: "fixed", zIndex: 500 }}
    >
      <div className="flex h-full w-full flex-col overflow-hidden rounded-xl border bg-card shadow-lg">
        <div className="ct-panel-handle flex shrink-0 cursor-grab items-center justify-between gap-2 border-b bg-sidebar px-3 py-2 select-none">
          <span className="truncate font-heading text-sm font-semibold">
            {title}
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Close ${title}`}
            className="text-muted-foreground hover:text-destructive"
            onClick={onClose}
          >
            <X />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-4">{children}</div>
      </div>
    </Rnd>,
    document.body
  );
}
