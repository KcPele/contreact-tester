"use client";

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
import { WorkspaceDialog } from "@/components/debug/workspace-dialog";
import { ActivityDrawer } from "@/components/debug/activity-drawer";
import { usePanelsStore } from "@/lib/stores/panels-store";
import { useState } from "react";

/** Header wrench menu: signature debugger, calldata decoder, workspace, log. */
export function ToolsMenu() {
  const [workspaceOpen, setWorkspaceOpen] = useState(false);

  const activityOpen = usePanelsStore(
    (s) => (s.panels.activity?.open ?? false) && !s.panels.activity?.minimized
  );
  const calldataOpen = usePanelsStore(
    (s) =>
      (s.panels["calldata-decoder"]?.open ?? false) &&
      !s.panels["calldata-decoder"]?.minimized
  );
  const signatureOpen = usePanelsStore(
    (s) =>
      (s.panels["signature-debugger"]?.open ?? false) &&
      !s.panels["signature-debugger"]?.minimized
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

  function toggleCalldataDecoder() {
    if (calldataOpen) {
      closePanel("calldata-decoder");
    } else {
      openPanel("calldata-decoder", {
        kind: "calldata-decoder",
        w: 480,
        h: 560,
        x: Math.max(24, window.innerWidth - 520),
        y: 110,
      });
    }
  }

  function toggleSignatureDebugger() {
    if (signatureOpen) {
      closePanel("signature-debugger");
    } else {
      openPanel("signature-debugger", {
        kind: "signature-debugger",
        w: 460,
        h: 600,
        x: 160,
        y: 110,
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
            <DropdownMenuItem onSelect={toggleSignatureDebugger}>
              <PenTool /> Signature debugger
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={toggleCalldataDecoder}>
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

      <WorkspaceDialog open={workspaceOpen} onOpenChange={setWorkspaceOpen} />
      <ActivityDrawer />
    </>
  );
}
