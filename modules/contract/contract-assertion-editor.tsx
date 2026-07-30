"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type {
  ContractAssertion,
  ContractAssertionKind,
  ContractTestCase,
} from "@/lib/testing/contract-types";
import {
  CONTRACT_ASSERTION_CATALOGUE,
  contractAssertionKindsForMode,
} from "./assertion-catalogue";
import { ContractAssertionForm } from "./contract-assertion-form";
import { useContractAssertions } from "./hooks/use-contract-assertions";

/** The assertion list and add/edit flow for one contract test case. */
export function ContractAssertionEditor({
  testCase,
}: {
  testCase: ContractTestCase;
}) {
  const assertions = useContractAssertions(testCase);
  const [adding, setAdding] = useState<ContractAssertionKind | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const kindsByGroup = contractAssertionKindsForMode(testCase.mode);

  return (
    <div className="flex flex-col gap-2">
      {testCase.assertions.length === 0 && adding === null ? (
        <p className="text-xs text-muted-foreground">
          No assertions yet — a case without assertions always passes. Add one
          to make the run meaningful.
        </p>
      ) : null}

      <ul className="flex flex-col gap-1.5">
        {testCase.assertions.map((assertion) =>
          editingId === assertion.id ? (
            <li key={assertion.id}>
              <ContractAssertionForm
                kind={assertion.kind}
                editing={assertion}
                onSave={(updated) => {
                  assertions.update(assertion.id, updated);
                  setEditingId(null);
                }}
                onCancel={() => setEditingId(null)}
              />
            </li>
          ) : (
            <AssertionRow
              key={assertion.id}
              assertion={assertion}
              onToggle={(enabled) => assertions.toggle(assertion.id, enabled)}
              onEdit={() => {
                setAdding(null);
                setEditingId(assertion.id);
              }}
              onRemove={() => assertions.remove(assertion.id)}
            />
          )
        )}
      </ul>

      {adding !== null ? (
        <ContractAssertionForm
          kind={adding}
          onSave={(assertion) => {
            assertions.add(assertion);
            setAdding(null);
          }}
          onCancel={() => setAdding(null)}
        />
      ) : (
        <div className="flex items-center gap-2">
          <Select
            value=""
            onValueChange={(value) => {
              setEditingId(null);
              setAdding(value as ContractAssertionKind);
            }}
          >
            <SelectTrigger className="w-auto gap-2" size="sm">
              <Plus data-icon="inline-start" />
              <SelectValue placeholder="Add assertion" />
            </SelectTrigger>
            <SelectContent>
              {[...kindsByGroup.entries()].map(([group, kinds]) => (
                <SelectGroup key={group}>
                  <SelectLabel>{group}</SelectLabel>
                  {kinds.map((kind) => (
                    <SelectItem key={kind} value={kind}>
                      {CONTRACT_ASSERTION_CATALOGUE[kind].label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          <span className="text-xs text-muted-foreground">
            Kinds are filtered for {testCase.mode} mode.
          </span>
        </div>
      )}
    </div>
  );
}

function AssertionRow({
  assertion,
  onToggle,
  onEdit,
  onRemove,
}: {
  assertion: ContractAssertion;
  onToggle: (enabled: boolean) => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2">
      <Switch
        checked={assertion.enabled}
        onCheckedChange={onToggle}
        aria-label={`Enable ${assertion.label}`}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm">{assertion.label}</span>
        <span className="truncate font-mono text-xs text-muted-foreground">
          {summarizeConfig(assertion)}
        </span>
      </div>
      <Badge variant="outline">
        {CONTRACT_ASSERTION_CATALOGUE[assertion.kind].group}
      </Badge>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onEdit}
        aria-label={`Edit ${assertion.label}`}
      >
        <Pencil />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onRemove}
        aria-label={`Delete ${assertion.label}`}
      >
        <Trash2 />
      </Button>
    </li>
  );
}

function summarizeConfig(assertion: ContractAssertion): string {
  const entries = Object.entries(assertion.config as Record<string, unknown>);
  if (entries.length === 0) return assertion.kind;
  return entries
    .map(([key, value]) => `${key} = ${typeof value === "string" ? value : JSON.stringify(value)}`)
    .join(" · ");
}
