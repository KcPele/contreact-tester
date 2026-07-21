"use client";

import { useEffect } from "react";
import { Anchor } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BackendPanel } from "@/components/backend-panel/backend-panel";
import { EndpointCard } from "@/components/backend-panel/endpoint-card";
import { EndpointFormFields } from "@/components/backend-panel/endpoint-form";
import { CalldataDecoderContent } from "@/components/debug/calldata-decoder";
import { SignatureDebuggerContent } from "@/components/debug/signature-debugger";
import { useContractsStore } from "@/lib/stores/contracts-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { usePanelsStore } from "@/lib/stores/panels-store";
import { ContractPanel } from "./contract-panel";
import { FloatingPanel } from "./floating-panel";
import { PanelTaskbar } from "./panel-taskbar";
import { SectionPanel } from "./section-panel";

/**
 * Renders every open floating panel + the minimized-panel taskbar. Must sit
 * inside the page's DndContext so cross-panel value drags work.
 */
export function PanelHost({ contractId }: { contractId?: string }) {
  const panels = usePanelsStore((s) => s.panels);
  const setBackendDocked = usePanelsStore((s) => s.setBackendDocked);
  const closeTopPanel = usePanelsStore((s) => s.closeTopPanel);
  const contracts = useContractsStore((s) => s.contracts);
  const formOpen = useEndpointsStore((s) => s.formOpen);
  const editingId = useEndpointsStore((s) => s.editingId);
  const closeForm = useEndpointsStore((s) => s.closeForm);
  const endpoints = useEndpointsStore((s) => s.endpoints);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      const el = e.target as HTMLElement;
      const tag = el?.tagName;
      // Don't steal ESC from inputs, textareas, selects, or content-editables.
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        el?.isContentEditable
      )
        return;
      closeTopPanel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeTopPanel]);

  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-50">
        {Object.values(panels)
          .filter((p) => p.open && !p.minimized)
          .map((panel) => {
          if (panel.kind === "endpoint") {
            const endpoint = endpoints.find((e) => e.id === panel.endpointId);
            if (!endpoint) return null;
            return (
              <FloatingPanel
                key={panel.id}
                panel={panel}
                title={endpoint.name}
              >
                <EndpointCard endpoint={endpoint} floating />
              </FloatingPanel>
            );
          }

          if (panel.kind === "calldata-decoder") {
            return (
              <FloatingPanel
                key={panel.id}
                panel={panel}
                title="Calldata decoder"
              >
                <CalldataDecoderContent />
              </FloatingPanel>
            );
          }

          if (panel.kind === "signature-debugger") {
            return (
              <FloatingPanel
                key={panel.id}
                panel={panel}
                title="Signature debugger"
              >
                <SignatureDebuggerContent />
              </FloatingPanel>
            );
          }

          if (panel.kind === "endpoint-form") {
            if (!formOpen) return null;
            return (
              <FloatingPanel
                key={panel.id}
                panel={panel}
                title={editingId ? "Edit endpoint" : "Add endpoint"}
                onClose={closeForm}
              >
                {/* keyed so switching add/edit targets resets the fields */}
                <EndpointFormFields key={editingId ?? "new"} />
              </FloatingPanel>
            );
          }

          if (panel.kind === "backend") {
            if (panel.docked) return null;
            return (
              <FloatingPanel
                key={panel.id}
                panel={panel}
                title="Backend"
                headerActions={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Dock backend panel"
                    className="text-muted-foreground"
                    onClick={() => setBackendDocked(true)}
                  >
                    <Anchor />
                  </Button>
                }
              >
                <BackendPanel contractId={contractId} floating />
              </FloatingPanel>
            );
          }

          const contract = contracts.find((c) => c.id === panel.contractId);
          if (!contract) return null;

          if (
            panel.kind === "state" ||
            panel.kind === "read" ||
            panel.kind === "write"
          ) {
            const sectionLabel =
              panel.kind === "state"
                ? "State"
                : panel.kind === "read"
                  ? "Read"
                  : "Write";
            return (
              <FloatingPanel
                key={panel.id}
                panel={panel}
                title={`${contract.name} — ${sectionLabel}`}
              >
                <SectionPanel contract={contract} kind={panel.kind} />
              </FloatingPanel>
            );
          }

          return (
            <FloatingPanel key={panel.id} panel={panel} title={contract.name}>
              <ContractPanel contract={contract} />
            </FloatingPanel>
          );
          })}
      </div>
      <PanelTaskbar />
    </>
  );
}
