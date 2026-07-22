"use client";

import { useState } from "react";
import { Plus, Sparkles } from "lucide-react";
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
import { useContractForm } from "./hooks/use-contract-form";
import { ContractFormFields } from "./contract-form-fields";

export function AddContractDialog({ disabled }: { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const form = useContractForm(() => setOpen(false));

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) form.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button disabled={disabled}>
          <Plus data-icon="inline-start" />
          Add Contract
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl">
            Register a contract
          </DialogTitle>
          <DialogDescription>
            Paste the ABI and address — we generate the interaction page from
            it.
          </DialogDescription>
        </DialogHeader>

        <ContractFormFields form={form} />

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={form.submit}>
            <Sparkles data-icon="inline-start" />
            Generate
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
