"use client";

import { useState } from "react";
import {
  Activity,
  FileSearch,
  FolderInput,
  PenTool,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SignatureDebugger } from "@/components/debug/signature-debugger";
import { CalldataDecoder } from "@/components/debug/calldata-decoder";
import { WorkspaceDialog } from "@/components/debug/workspace-dialog";
import { ActivityDrawer } from "@/components/debug/activity-drawer";
import { usePanelsStore } from "@/lib/stores/panels-store";

/** Header wrench menu: signature debugger, calldata decoder, workspace, log. */
export function ToolsMenu() {
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [calldataOpen, setCalldataOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const activityOpen = usePanelsStore(
    (s) => (s.panels.activity?.open ?? false) && !s.panels.activity?.minimized
  );
  const openPanel = usePanelsStore((s) => s.openPanel);
  const closePanel = usePanelsStore((s) => s.closePanel);

  function toggleActivity() {
    if (activityOpen) {
      closePanel("activity");
    } else {
      openPanel("activity", {
        kind: "activity",
        w: 440,
        h: 500,
        x: Math.max(24, window.innerWidth - 470),
        y: Math.max(24, window.innerHeight - 540),
      });
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Debug tools">
            <Wrench />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuItem onSelect={() => setSignatureOpen(true)}>
              <PenTool /> Signature debugger
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setCalldataOpen(true)}>
              <FileSearch /> Calldata decoder
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={toggleActivity}>
              <Activity /> Activity log
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setWorkspaceOpen(true)}>
              <FolderInput /> Workspace &amp; RPC
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <SignatureDebugger open={signatureOpen} onOpenChange={setSignatureOpen} />
      <CalldataDecoder open={calldataOpen} onOpenChange={setCalldataOpen} />
      <WorkspaceDialog open={workspaceOpen} onOpenChange={setWorkspaceOpen} />
      <ActivityDrawer />
    </>
  );
}
