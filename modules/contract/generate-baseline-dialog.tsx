"use client";

import { useMemo, useState } from "react";
import { CircleAlert, Info, WandSparkles } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useContractTestsStore } from "@/lib/stores/contract-tests-store";
import {
  generateContractCases,
  type GenerateContractCasesResult,
} from "@/lib/testing/contract-generate";
import type { SavedContract } from "@/modules/dashboard/types";

/** Preview and apply a deterministic ABI-generated baseline. */
export function GenerateBaselineDialog({
  contract,
}: {
  contract: SavedContract;
}) {
  const [open, setOpen] = useState(false);
  const upsert = useContractTestsStore((s) => s.upsertGeneratedCases);
  const preview = useMemo(
    () => (open ? generateContractCases(contract.id, contract.abi) : null),
    [open, contract.id, contract.abi]
  );

  function handleApply() {
    if (!preview) return;
    upsert(contract.id, preview.cases);
    toast.success(
      `Added ${preview.cases.length} generated ${preview.cases.length === 1 ? "case" : "cases"}.`
    );
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <WandSparkles data-icon="inline-start" />
          Generate baseline
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Generate a baseline from the ABI</DialogTitle>
          <DialogDescription>
            Deterministic and idempotent — regenerating updates the same cases
            and never touches cases you edited. Probes that need judgement
            arrive disabled.
          </DialogDescription>
        </DialogHeader>
        {preview ? <GeneratePreview preview={preview} /> : null}
        <DialogFooter>
          <Button onClick={handleApply} disabled={!preview || preview.cases.length === 0}>
            Add {preview?.cases.length ?? 0}{" "}
            {preview && preview.cases.length === 1 ? "case" : "cases"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function GeneratePreview({
  preview,
}: {
  preview: GenerateContractCasesResult;
}) {
  const byKind = useMemo(() => {
    const counts = new Map<string, number>();
    for (const testCase of preview.cases) {
      const kind = testCase.name.includes("reverts for a non-owner")
        ? "Access-control probes"
        : testCase.name.includes("accepts value")
          ? "Payable probes"
          : testCase.name === "ABI surface pins"
            ? "ABI surface pins"
            : testCase.name.includes("—")
              ? "Boundary cases"
              : "View snapshots";
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
    return [...counts.entries()];
  }, [preview.cases]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        {byKind.map(([kind, count]) => (
          <Badge key={kind} variant="secondary">
            {kind} · {count}
          </Badge>
        ))}
      </div>
      {preview.findings.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {preview.findings.map((finding, index) => (
            <li
              key={index}
              className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${
                finding.severity === "warning"
                  ? "border-destructive/30 bg-destructive/5 text-destructive"
                  : "text-muted-foreground"
              }`}
            >
              {finding.severity === "warning" ? (
                <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
              ) : (
                <Info className="mt-0.5 size-3.5 shrink-0" />
              )}
              {finding.message}
            </li>
          ))}
        </ul>
      ) : null}
      {preview.skipped.length > 0 ? (
        <ScrollArea className="max-h-28">
          <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
            {preview.skipped.map((skip, index) => (
              <li key={index}>
                <span className="font-mono">{skip.signature || skip.kind}</span>{" "}
                — {skip.reason}
              </li>
            ))}
          </ul>
        </ScrollArea>
      ) : null}
    </div>
  );
}
