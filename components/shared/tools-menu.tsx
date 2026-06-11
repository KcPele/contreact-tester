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

/** Header wrench menu: signature debugger, calldata decoder, workspace, log. */
export function ToolsMenu() {
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [calldataOpen, setCalldataOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);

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
            <DropdownMenuItem onSelect={() => setActivityOpen((v) => !v)}>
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
      {activityOpen ? (
        <ActivityDrawer onClose={() => setActivityOpen(false)} />
      ) : null}
    </>
  );
}
