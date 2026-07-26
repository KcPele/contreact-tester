"use client";

import type { ReactNode } from "react";
import { PictureInPicture2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { usePanelsStore, type PanelState } from "@/lib/stores/panels-store";

/**
 * Wraps any card/section with a pop-out control. While floating (rendered by
 * PanelHost), the original spot shows a placeholder with a dock-back button.
 */
export function FloatableCard({
  kind,
  contractId,
  label,
  defaultWidth = 560,
  defaultHeight = 600,
  children,
}: {
  kind: Extract<PanelState["kind"], "state" | "read" | "write">;
  contractId: string;
  label: string;
  defaultWidth?: number;
  defaultHeight?: number;
  children: ReactNode;
}) {
  const panelId = `${kind}:${contractId}`;
  const isFloating = usePanelsStore((s) => s.panels[panelId]?.open ?? false);
  const openPanel = usePanelsStore((s) => s.openPanel);
  const closePanel = usePanelsStore((s) => s.closePanel);
  const setMinimized = usePanelsStore((s) => s.setMinimized);
  const bringToFront = usePanelsStore((s) => s.bringToFront);
  const centerPanel = usePanelsStore((s) => s.centerPanel);

  if (isFloating) {
    return (
      <Empty className="border border-dashed py-10">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <PictureInPicture2 />
          </EmptyMedia>
          <EmptyTitle className="font-heading text-lg">
            {label} is floating
          </EmptyTitle>
          <EmptyDescription>
            Drag it anywhere on screen — or dock it back here.
          </EmptyDescription>
        </EmptyHeader>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setMinimized(panelId, false);
              centerPanel(panelId);
              bringToFront(panelId);
            }}
          >
            Bring to front
          </Button>
          <Button onClick={() => closePanel(panelId)}>Dock back</Button>
        </div>
      </Empty>
    );
  }

  return (
    <div className="relative">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Float ${label}`}
        className="absolute top-3 right-3 z-10 text-muted-foreground"
        onClick={() =>
          openPanel(panelId, {
            kind,
            contractId,
            w: defaultWidth,
            h: defaultHeight,
          })
        }
      >
        <PictureInPicture2 />
      </Button>
      {children}
    </div>
  );
}
