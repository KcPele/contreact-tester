"use client";

import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useContractForm } from "./hooks/use-contract-form";
import { ContractFormFields } from "./contract-form-fields";
import type { SavedContract } from "./types";

/**
 * Edit an existing contract's name, chain, address, or ABI. Controlled by the
 * card so the form is seeded from (and re-seeded on open with) that contract.
 */
export function EditContractDialog({
  contract,
  open,
  onOpenChange,
}: {
  contract: SavedContract;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const form = useContractForm(() => onOpenChange(false), contract);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Re-seed from the contract every time it opens; discard edits on close.
        if (next) form.reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl">
            Edit contract
          </DialogTitle>
          <DialogDescription>
            Update the name, chain, address, or ABI. Changes apply to this
            contract&apos;s interaction page immediately.
          </DialogDescription>
        </DialogHeader>

        <ContractFormFields form={form} />

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={form.submit}>
            <Save data-icon="inline-start" />
            Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
