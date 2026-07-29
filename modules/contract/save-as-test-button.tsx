"use client";

import { useState } from "react";
import { BookmarkPlus } from "lucide-react";
import { toast } from "sonner";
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
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ContractExecutionMode } from "@/lib/testing/contract-types";
import type { SavedContract } from "@/modules/dashboard/types";
import type { FunctionMeta } from "./types";
import { useSaveAsTest } from "./hooks/use-save-as-test";
import type { InputState } from "./hooks/use-input-state";

type SaveAsTestButtonProps = {
  contract: SavedContract;
  meta: FunctionMeta;
  state: InputState;
};

export function SaveAsTestButton({
  contract,
  meta,
  state,
}: SaveAsTestButtonProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(meta.signature);
  const [mode, setMode] = useState<ContractExecutionMode>(
    meta.kind === "read" ? "read" : "simulate"
  );
  const save = useSaveAsTest(contract, meta, state);

  function handleSave() {
    const result = save({ name: name.trim(), mode });
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(`Saved “${name.trim()}” as a test case.`);
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" disabled={!state.allValid}>
          <BookmarkPlus data-icon="inline-start" />
          Save as test
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save as test case</DialogTitle>
          <DialogDescription>
            Captures the current inputs for{" "}
            <span className="font-mono">{meta.signature}</span>. Assertions and
            runs are managed from the Tests tab.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel htmlFor="save-test-name">Name</FieldLabel>
            <Input
              id="save-test-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
            />
          </Field>
          {meta.kind === "write" ? (
            <Field>
              <FieldLabel htmlFor="save-test-mode">Execution mode</FieldLabel>
              <Select
                value={mode}
                onValueChange={(value) =>
                  setMode(value as ContractExecutionMode)
                }
              >
                <SelectTrigger id="save-test-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="simulate">
                    Simulate — nothing is mined (default)
                  </SelectItem>
                  <SelectItem value="write">
                    Write — real transaction, requires per-run opt-in
                  </SelectItem>
                </SelectContent>
              </Select>
            </Field>
          ) : null}
        </div>
        <DialogFooter>
          <Button onClick={handleSave} disabled={name.trim() === ""}>
            Save test case
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
