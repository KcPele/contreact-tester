"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ApiTestSuite } from "@/lib/testing/types";

export function TestSuiteConfirmDialog({
  suite,
  action,
  onClose,
  onConfirm,
}: {
  suite: ApiTestSuite;
  action: "duplicate" | "delete" | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const label = action === "duplicate" ? "Duplicate" : "Delete";
  return (
    <Dialog open={action !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{label} test suite</DialogTitle>
          <DialogDescription>
            {label} &quot;{suite.name}&quot; with its current ordered case list?
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            variant={action === "delete" ? "destructive" : "default"}
            onClick={onConfirm}
          >
            {label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
