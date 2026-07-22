"use client";

import { AlertCircle, Plus, WandSparkles } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { TestCaseCard } from "./test-case-card";
import { TestCaseEditorDialog } from "./test-case-editor-dialog";
import { useTestCaseEndpoint } from "./test-case-endpoint-hook";

export function TestCaseEndpointSection({
  endpoint,
  hasAuthentication,
}: {
  endpoint: EndpointConfig;
  hasAuthentication: boolean;
}) {
  const authoring = useTestCaseEndpoint(endpoint, hasAuthentication);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge variant="outline" className="font-mono">{endpoint.method}</Badge>
          <span className="truncate">{endpoint.name}</span>
        </CardTitle>
        <CardDescription className="truncate font-mono">{endpoint.url}</CardDescription>
        <CardAction className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" size="xs" onClick={authoring.generate}>
            <WandSparkles data-icon="inline-start" />
            Generate
          </Button>
          <Button variant="outline" size="xs" onClick={() => authoring.setAdding(true)}>
            <Plus data-icon="inline-start" />
            Add
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Field orientation="responsive">
          <FieldLabel htmlFor={`response-time-${endpoint.id}`}>Response-time baseline</FieldLabel>
          <Input
            id={`response-time-${endpoint.id}`}
            type="number"
            min={1}
            className="max-w-32"
            value={authoring.responseTimeLimitMs}
            onChange={(event) => authoring.updateResponseTimeLimit(event.target.value)}
          />
          <FieldDescription>Milliseconds used by generated timing cases.</FieldDescription>
        </Field>

        {authoring.skipped.length > 0 ? (
          <Alert>
            <AlertCircle />
            <AlertTitle>Some recommendations were skipped</AlertTitle>
            <AlertDescription>
              <ul className="flex list-disc flex-col gap-1 pl-4">
                {authoring.skipped.map((item) => (
                  <li key={`${item.kind}:${item.reason}`}>{item.reason}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}

        {authoring.testCases.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>No test cases yet</EmptyTitle>
              <EmptyDescription>
                Generate a baseline from endpoint metadata or add a custom case.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm" onClick={authoring.generate}>
                <WandSparkles data-icon="inline-start" />
                Generate recommended cases
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {authoring.testCases.map((testCase) => (
              <TestCaseCard key={testCase.id} testCase={testCase} />
            ))}
          </div>
        )}
      </CardContent>

      {authoring.adding ? (
        <TestCaseEditorDialog
          endpointId={endpoint.id}
          open
          onOpenChange={authoring.setAdding}
        />
      ) : null}
    </Card>
  );
}
