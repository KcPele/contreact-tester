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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CHAINS, SUPPORTED_CHAIN_IDS, type SupportedChainId } from "@/lib/chains";
import { useContractForm } from "./hooks/use-contract-form";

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

        <FieldGroup>
          <div className="grid grid-cols-2 gap-4">
            <Field data-invalid={form.errors.name ? true : undefined}>
              <FieldLabel htmlFor="contract-name">Name</FieldLabel>
              <Input
                id="contract-name"
                placeholder="Fixed Deposit Vault"
                value={form.name}
                onChange={(e) => form.setName(e.target.value)}
                aria-invalid={form.errors.name ? true : undefined}
              />
              {form.errors.name ? (
                <FieldError>{form.errors.name}</FieldError>
              ) : null}
            </Field>

            <Field data-invalid={form.errors.chainId ? true : undefined}>
              <FieldLabel htmlFor="contract-chain">Chain</FieldLabel>
              <Select
                value={String(form.chainId)}
                onValueChange={(v) =>
                  form.setChainId(Number(v) as SupportedChainId)
                }
              >
                <SelectTrigger id="contract-chain" className="w-full">
                  <SelectValue placeholder="Select chain" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {SUPPORTED_CHAIN_IDS.map((id) => (
                      <SelectItem key={id} value={String(id)}>
                        {CHAINS[id].label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          </div>

          <Field data-invalid={form.errors.address ? true : undefined}>
            <FieldLabel htmlFor="contract-address">Contract address</FieldLabel>
            <Input
              id="contract-address"
              placeholder="0x…"
              className="font-mono"
              value={form.address}
              onChange={(e) => form.setAddress(e.target.value)}
              aria-invalid={form.errors.address ? true : undefined}
            />
            {form.errors.address ? (
              <FieldError>{form.errors.address}</FieldError>
            ) : null}
          </Field>

          <Field data-invalid={form.errors.abiText ? true : undefined}>
            <FieldLabel htmlFor="contract-abi">ABI</FieldLabel>
            <Textarea
              id="contract-abi"
              placeholder='[{"type":"function","name":"deposit", …}]'
              className="max-h-64 min-h-40 font-mono text-xs"
              value={form.abiText}
              onChange={(e) => form.setAbiText(e.target.value)}
              aria-invalid={form.errors.abiText ? true : undefined}
            />
            {form.errors.abiText ? (
              <FieldError>{form.errors.abiText}</FieldError>
            ) : (
              <FieldDescription>
                The full ABI JSON array — read and write functions are detected
                automatically.
              </FieldDescription>
            )}
          </Field>
        </FieldGroup>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={form.generate}>
            <Sparkles data-icon="inline-start" />
            Generate
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
