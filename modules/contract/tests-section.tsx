"use client";

import { Copy, FlaskConical, Trash2 } from "lucide-react";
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
import { useContractTests } from "./hooks/use-contract-tests";

const MODE_BADGE_VARIANT = {
  read: "outline",
  simulate: "secondary",
  write: "destructive",
} as const;

export function TestsSection({ contract }: { contract: SavedContract }) {
  const { cases, toggle, duplicate, remove } = useContractTests(contract.id);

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
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3">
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
    </li>
  );
}
