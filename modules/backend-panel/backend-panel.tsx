"use client";

import { Minus, PictureInPicture2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { usePanelsStore } from "@/lib/stores/panels-store";
import { useBackendProfile } from "@/lib/stores/auth-store";
import { AuthSection } from "./auth-section";
import { EndpointList } from "./endpoint-list";

/**
 * Backend auth + endpoint playground. Renders docked (page grid aside) by
 * default; the same subtree also renders inside a FloatingPanel when
 * undocked, so drag wiring is identical in both modes.
 */
export function BackendPanel({
  contractId,
  floating = false,
}: {
  contractId?: string;
  floating?: boolean;
}) {
  const profile = useBackendProfile(contractId);
  const setBackendDocked = usePanelsStore((s) => s.setBackendDocked);
  const setMinimized = usePanelsStore((s) => s.setMinimized);
  const openPanel = usePanelsStore((s) => s.openPanel);

  const content = (
    <>
      <AuthSection contractId={contractId} />
      <Separator />
      <EndpointList profileId={profile.id} />
    </>
  );

  if (floating) {
    return <div className="flex flex-col gap-5">{content}</div>;
  }

  return (
    <aside className="sticky top-24 flex h-fit max-h-[calc(100vh-7.5rem)] flex-col gap-5 overflow-y-auto rounded-xl border bg-sidebar p-5">
      <div className="absolute top-3 right-3 flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Float backend panel"
          className="text-muted-foreground"
          onClick={() => setBackendDocked(false)}
        >
          <PictureInPicture2 />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Minimize backend panel"
          className="text-muted-foreground"
          onClick={() => {
            openPanel("backend", { kind: "backend", docked: true });
            setMinimized("backend", true);
          }}
        >
          <Minus />
        </Button>
      </div>
      {content}
    </aside>
  );
}
