"use client";

import { useState } from "react";
import { ShieldCheck, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { ContractInvariant } from "@/lib/testing/contract-types";
import type { SavedContract } from "@/modules/dashboard/types";
import { useContractInvariants } from "./hooks/use-contract-invariants";
import { describeInvariant, RULE_OPTIONS, type RuleForm } from "./utils/invariant-form";

function InvariantRow({
  invariant,
  onToggle,
  onRemove,
}: {
  invariant: ContractInvariant;
  onToggle: () => void;
  onRemove: () => void;
}) {
  return (
    <li className="flex items-center justify-between gap-3 rounded-lg border p-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{invariant.name}</p>
        <p className="truncate font-mono text-xs text-muted-foreground">
          {describeInvariant(invariant)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Switch
          checked={invariant.enabled}
          onCheckedChange={onToggle}
          aria-label={`Enable ${invariant.name}`}
        />
        <Button type="button" size="sm" variant="ghost" onClick={onRemove} aria-label="Delete invariant">
          <Trash2 />
        </Button>
      </div>
    </li>
  );
}

export function InvariantsPanel({ contract }: { contract: SavedContract }) {
  const { invariants, probeCandidates, add, remove, toggle } = useContractInvariants(contract);
  const [form, setForm] = useState<RuleForm>({
    name: "",
    signature: probeCandidates[0]?.signature ?? "",
    rule: "monotonic-up",
    operand: "",
  });
  const [error, setError] = useState<string | null>(null);

  function submit(): void {
    const option = RULE_OPTIONS.find((entry) => entry.value === form.rule);
    if (!option || !form.signature) return;
    const built = option.build(form);
    if (!built.ok) {
      setError(built.error);
      return;
    }
    const result = add({
      name: form.name.trim() || `${form.signature} ${form.rule}`,
      enabled: true,
      probes: [{ key: "probe", functionSignature: form.signature, inputs: {} }],
      rule: built.rule,
    });
    setError(result.ok ? null : result.error);
    if (result.ok) setForm((current) => ({ ...current, name: "", operand: "" }));
  }

  if (probeCandidates.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        Invariants read a zero-input view function. This ABI exposes none, so there is nothing to observe between steps.
      </p>
    );
  }

  const needsOperand = RULE_OPTIONS.find((entry) => entry.value === form.rule)?.needsOperand;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <ShieldCheck className="size-4 text-muted-foreground" />
        <p className="text-sm font-medium">Invariants</p>
        <Badge variant="outline" className="text-xs">{invariants.length}</Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        Checked after every step of a run. A break fails the step that caused it.
      </p>

      {invariants.length > 0 && (
        <ul className="flex max-h-56 flex-col gap-1.5 overflow-y-auto pr-1">
          {invariants.map((invariant) => (
            <InvariantRow
              key={invariant.id}
              invariant={invariant}
              onToggle={() => toggle(invariant.id)}
              onRemove={() => remove(invariant.id)}
            />
          ))}
        </ul>
      )}

      <div className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2">
        <Input
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
          placeholder="Name (optional)"
          aria-label="Invariant name"
        />
        <Select
          value={form.signature}
          onValueChange={(value) => setForm({ ...form, signature: value })}
        >
          <SelectTrigger aria-label="Probe function"><SelectValue /></SelectTrigger>
          <SelectContent>
            {probeCandidates.map((candidate) => (
              <SelectItem key={candidate.signature} value={candidate.signature}>
                {candidate.signature}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={form.rule}
          onValueChange={(value) => setForm({ ...form, rule: value as RuleForm["rule"] })}
        >
          <SelectTrigger aria-label="Invariant rule"><SelectValue /></SelectTrigger>
          <SelectContent>
            {RULE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {needsOperand ? (
          <Input
            value={form.operand}
            onChange={(event) => setForm({ ...form, operand: event.target.value })}
            placeholder={needsOperand}
            aria-label="Comparison value"
          />
        ) : (
          <div className="hidden sm:block" />
        )}
        <Button type="button" onClick={submit} className="sm:col-span-2">
          Add invariant
        </Button>
        {error && <p className="text-xs text-destructive sm:col-span-2">{error}</p>}
      </div>
    </div>
  );
}
