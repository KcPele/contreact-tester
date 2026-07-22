"use client";

import { Copy, Pencil, Play, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { Spinner } from "@/components/ui/spinner";
import type { EndpointConfig } from "@/lib/endpoints/types";
import type { ApiTestCase, ApiTestSuite } from "@/lib/testing/types";
import { useSuiteCard } from "./test-suite-card-hook";
import { TestSuiteConfirmDialog } from "./test-suite-confirm-dialog";
import { TestSuiteEditorDialog } from "./test-suite-editor-dialog";

export function TestSuiteCard({
  backendId,
  endpoints,
  testCases,
  suite,
  isRunning,
  onRun,
}: {
  backendId: string;
  endpoints: EndpointConfig[];
  testCases: ApiTestCase[];
  suite: ApiTestSuite;
  isRunning: boolean;
  onRun: () => void;
}) {
  const card = useSuiteCard(suite);
  const casesById = new Map(testCases.map((testCase) => [testCase.id, testCase]));
  const orderedCases = suite.testCaseIds.flatMap((id) => casesById.get(id) ?? []);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{suite.name}</CardTitle>
          <CardDescription>
            {suite.description || `${orderedCases.length} ordered test cases`}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">
              {orderedCases.length} case{orderedCases.length === 1 ? "" : "s"}
            </Badge>
            {suite.stopOnFailure ? <Badge variant="outline">stop on failure</Badge> : null}
          </div>
          {orderedCases.length > 0 ? (
            <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-muted-foreground">
              {orderedCases.map((testCase) => (
                <li key={testCase.id}>{testCase.name}</li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted-foreground">No valid cases remain in this suite.</p>
          )}
          <Field orientation="horizontal">
            <Switch
              id={`suite-stop-${suite.id}`}
              checked={suite.stopOnFailure}
              onCheckedChange={card.toggleStopOnFailure}
            />
            <FieldLabel htmlFor={`suite-stop-${suite.id}`}>Stop on failure</FieldLabel>
          </Field>
        </CardContent>
        <CardFooter className="flex flex-wrap justify-end gap-2">
          <Button
            size="xs"
            disabled={isRunning || orderedCases.length === 0}
            onClick={onRun}
          >
            {isRunning ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <Play data-icon="inline-start" />
            )}
            Run suite
          </Button>
          <Button variant="ghost" size="xs" onClick={() => card.setEditing(true)}>
            <Pencil data-icon="inline-start" />Edit
          </Button>
          <Button
            variant="outline"
            size="xs"
            onClick={() => card.setPendingAction("duplicate")}
          >
            <Copy data-icon="inline-start" />Duplicate
          </Button>
          <Button
            variant="destructive"
            size="xs"
            onClick={() => card.setPendingAction("delete")}
          >
            <Trash2 data-icon="inline-start" />Delete
          </Button>
        </CardFooter>
      </Card>

      {card.editing ? (
        <TestSuiteEditorDialog
          backendId={backendId}
          endpoints={endpoints}
          testCases={testCases}
          suite={suite}
          onOpenChange={card.setEditing}
        />
      ) : null}

      <TestSuiteConfirmDialog
        suite={suite}
        action={card.pendingAction}
        onClose={() => card.setPendingAction(null)}
        onConfirm={card.confirmAction}
      />
    </>
  );
}
