"use client";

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
import type { ContractForm } from "./hooks/use-contract-form";

/** Name / chain / address / ABI fields shared by the add and edit dialogs. */
export function ContractFormFields({ form }: { form: ContractForm }) {
  return (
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
            onValueChange={(v) => form.setChainId(Number(v) as SupportedChainId)}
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
  );
}
