"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLiveSessionStore } from "@/lib/stores/live-session-store";
import {
  restorePreJoinSnapshot,
  discardPreJoinSnapshot,
} from "@/lib/live/mirror";

const REASON_TEXT = {
  left: "You left the live session.",
  removed: "You were removed from the live session",
  ended: "The live session ended",
} as const;

/**
 * Keep-or-Clear choice raised whenever you exit a session (leave, removed,
 * or the owner ended it). Keep = continue from the session's state;
 * Clear = restore the snapshot taken when you joined.
 */
export function SessionExitDialog() {
  const exited = useLiveSessionStore((s) => s.exited);
  const setExited = useLiveSessionStore((s) => s.setExited);

  if (!exited) return null;

  const title = REASON_TEXT[exited.reason];
  const suffix = exited.byName ? ` by ${exited.byName}` : "";

  function keep() {
    discardPreJoinSnapshot();
    setExited(null);
  }

  function clear() {
    const restored = restorePreJoinSnapshot();
    if (!restored) {
      toast.error("No pre-session snapshot found — keeping the session's state.");
    }
    setExited(null);
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? null : keep())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-heading">
            {title}
            {exited.reason !== "left" ? suffix : ""}
          </DialogTitle>
          <DialogDescription>
            Everything the session produced — filled fields, results, panels,
            tokens — is still on your screen. Keep working with it, or clear
            it and restore exactly what you had before joining.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={clear}>
            Clear &amp; restore mine
          </Button>
          <Button onClick={keep}>Keep session work</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
