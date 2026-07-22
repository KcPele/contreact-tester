import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ConfirmReportRemoval } from "./test-reports-hooks";

export function TestReportsRemovalDialog({
  removal,
  runCount,
  onOpenChange,
  onConfirm,
}: {
  removal?: ConfirmReportRemoval;
  runCount: number;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={Boolean(removal)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {removal?.kind === "all" ? "Clear report history" : "Delete test report"}
          </DialogTitle>
          <DialogDescription>
            {removal?.kind === "all"
              ? `Delete all ${runCount} reports for this backend? This cannot be undone.`
              : `Delete “${removal?.run.name ?? "this report"}”? This cannot be undone.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="destructive" onClick={onConfirm}>
            <Trash2 data-icon="inline-start" /> Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
