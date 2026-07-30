"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Copy, FlaskConical, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Switch } from "@/components/ui/switch";
import type { ContractTestCase } from "@/lib/testing/contract-types";
import type { SavedContract } from "@/modules/dashboard/types";
import { ContractAssertionEditor } from "./contract-assertion-editor";
import { ContractRunResults } from "./contract-run-results";
import { GenerateBaselineDialog } from "./generate-baseline-dialog";
import { InvariantsPanel } from "./invariants-panel";
import { RunTestsBar } from "./run-tests-bar";
import { useContractInvariants } from "./hooks/use-contract-invariants";
import { useContractTestRun } from "./hooks/use-contract-test-run";
import { useContractTests } from "./hooks/use-contract-tests";

const MODE_BADGE_VARIANT = {
  read: "outline",
  simulate: "secondary",
  write: "destructive",
} as const;

export function TestsSection({ contract }: { contract: SavedContract }) {
  const { cases, toggle, duplicate, remove } = useContractTests(contract.id);
  const run = useContractTestRun(contract);
  const { invariants } = useContractInvariants(contract);
  const [allowWrites, setAllowWrites] = useState(false);
  const enabledCount = cases.filter((testCase) => testCase.enabled).length;
  const hasWriteCases = cases.some(
    (testCase) => testCase.enabled && testCase.mode === "write"
  );

  if (cases.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FlaskConical />
          </EmptyMedia>
          <EmptyTitle className="font-heading text-lg">
            No test cases yet
          </EmptyTitle>
          <EmptyDescription>
            Fill in a function&apos;s inputs in the Read or Write tab and choose
            “Save as test” to capture the call as a test case.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <RunTestsBar
        contract={contract}
        running={run.running}
        enabledCount={enabledCount}
        hasWriteCases={hasWriteCases}
        allowWrites={allowWrites}
        onAllowWritesChange={setAllowWrites}
        onRun={() => run.execute({ testCases: cases, allowWrites, invariants })}
        onCancel={run.cancel}
      />
      {run.latest ? <ContractRunResults run={run.latest} /> : null}
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {cases.length} {cases.length === 1 ? "case" : "cases"}
        </p>
        <GenerateBaselineDialog contract={contract} />
      </div>
      <ul className="flex flex-col gap-2">
        {cases.map((testCase) => (
          <TestCaseRow
            key={testCase.id}
            testCase={testCase}
            onToggle={(enabled) => toggle(testCase.id, enabled)}
            onDuplicate={() => duplicate(testCase.id)}
            onRemove={() => remove(testCase.id, testCase.name)}
          />
        ))}
      </ul>
      <InvariantsPanel contract={contract} />
    </div>
  );
}

function TestCaseRow({
  testCase,
  onToggle,
  onDuplicate,
  onRemove,
}: {
  testCase: ContractTestCase;
  onToggle: (enabled: boolean) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <li className="rounded-lg border">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setExpanded((current) => !current)}
          aria-label={`${expanded ? "Collapse" : "Expand"} ${testCase.name}`}
          aria-expanded={expanded}
        >
          {expanded ? <ChevronDown /> : <ChevronRight />}
        </Button>
        <Switch
          checked={testCase.enabled}
          onCheckedChange={onToggle}
          aria-label={`Enable ${testCase.name}`}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-medium">{testCase.name}</span>
          <span className="truncate font-mono text-xs text-muted-foreground">
            {testCase.functionSignature}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={MODE_BADGE_VARIANT[testCase.mode]}>
            {testCase.mode}
          </Badge>
          <Badge variant="outline">
            {testCase.assertions.length}{" "}
            {testCase.assertions.length === 1 ? "assertion" : "assertions"}
          </Badge>
          {testCase.source === "generated" ? (
            <Badge variant="outline">generated</Badge>
          ) : null}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onDuplicate}
            aria-label={`Duplicate ${testCase.name}`}
          >
            <Copy />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onRemove}
            aria-label={`Delete ${testCase.name}`}
          >
            <Trash2 />
          </Button>
        </div>
      </div>
      {expanded ? (
        <div className="border-t px-4 py-3">
          <ContractAssertionEditor testCase={testCase} />
        </div>
      ) : null}
    </li>
  );
}
