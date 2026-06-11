"use client";

import { ChevronUp, PanelTop, Server } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePanelsStore } from "@/lib/stores/panels-store";
import { useContractsStore } from "@/lib/stores/contracts-store";

/** Bottom-center chips for minimized panels — click to restore. */
export function PanelTaskbar() {
  const panels = usePanelsStore((s) => s.panels);
  const setMinimized = usePanelsStore((s) => s.setMinimized);
  const bringToFront = usePanelsStore((s) => s.bringToFront);
  const contracts = useContractsStore((s) => s.contracts);

  const minimized = Object.values(panels).filter(
    (p) => p.open && p.minimized
  );
  if (minimized.length === 0) return null;

  return (
    <div className="fixed bottom-4 left-1/2 z-[300] flex -translate-x-1/2 items-center gap-2 rounded-full border bg-card px-3 py-1.5 shadow-md">
      {minimized.map((panel) => {
        const contractName =
          contracts.find((c) => c.id === panel.contractId)?.name ?? "Contract";
        const label =
          panel.kind === "backend"
            ? "Backend"
            : panel.kind === "activity"
              ? "Activity log"
              : panel.kind === "endpoint-form"
                ? "Endpoint form"
              : panel.kind === "endpoint"
                ? "Endpoint"
                : panel.kind === "state"
              ? `${contractName} — State`
              : panel.kind === "read"
                ? `${contractName} — Read`
                : panel.kind === "write"
                  ? `${contractName} — Write`
                  : contractName;
        return (
          <Button
            key={panel.id}
            variant="ghost"
            size="sm"
            onClick={() => {
              setMinimized(panel.id, false);
              bringToFront(panel.id);
            }}
          >
            {panel.kind === "backend" ? (
              <Server data-icon="inline-start" />
            ) : (
              <PanelTop data-icon="inline-start" />
            )}
            {label}
            <ChevronUp data-icon="inline-end" />
          </Button>
        );
      })}
    </div>
  );
}
