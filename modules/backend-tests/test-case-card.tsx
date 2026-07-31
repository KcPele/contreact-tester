"use client";

import { Copy, Lightbulb, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import type { ApiTestCase } from "@/lib/testing/types";
import { AssertionSuggestionsDialog } from "./assertion-suggestions-dialog";
import { TestCaseEditorDialog } from "./test-case-editor-dialog";
import { useTestCaseCard } from "./test-case-card-hook";

export function TestCaseCard({ testCase }: { testCase: ApiTestCase }) {
  const card = useTestCaseCard(testCase);

  return (
    <>
      <Card size="sm">
        <CardHeader>
          <CardTitle className="flex min-w-0 items-center gap-2">
            <span className="truncate">{testCase.name}</span>
            <Badge variant="outline">{testCase.source}</Badge>
          </CardTitle>
          <CardDescription>
            {testCase.description || `${card.enabledAssertions} enabled assertion${card.enabledAssertions === 1 ? "" : "s"}`}
          </CardDescription>
          <CardAction>
            <Switch
              size="sm"
              checked={testCase.enabled}
              aria-label={`${testCase.enabled ? "Disable" : "Enable"} ${testCase.name}`}
              onCheckedChange={card.toggle}
            />
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Badge variant="secondary">{testCase.requestVariant}</Badge>
          {testCase.requestMutationPlan ? (
            <Badge variant="outline">
              {testCase.requestMutationPlan.mutations.length} structural mutation{testCase.requestMutationPlan.mutations.length === 1 ? "" : "s"}
            </Badge>
          ) : null}
          {testCase.requestMutationPlan && !testCase.enabled ? (
            <Badge variant="secondary">Review before enabling</Badge>
          ) : null}
          <Badge variant="secondary">
            {testCase.assertions.length} assertion{testCase.assertions.length === 1 ? "" : "s"}
          </Badge>
        </CardContent>
        <CardFooter className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" size="xs" onClick={() => card.setEditing(true)}>
            <Pencil data-icon="inline-start" />
            Edit
          </Button>
          <Button variant="ghost" size="xs" onClick={() => card.setSuggesting(true)}>
            <Lightbulb data-icon="inline-start" />
            Suggest
          </Button>
          <Button variant="ghost" size="xs" onClick={card.duplicate}>
            <Copy data-icon="inline-start" />
            Duplicate
          </Button>
          <Button
            variant="destructive"
            size="xs"
            onClick={() => card.setConfirmDelete(true)}
          >
            <Trash2 data-icon="inline-start" />
            Delete
          </Button>
        </CardFooter>
      </Card>

      {card.editing ? (
        <TestCaseEditorDialog
          endpointId={testCase.endpointId}
          testCase={testCase}
          open
          onOpenChange={card.setEditing}
        />
      ) : null}

      <AssertionSuggestionsDialog
        testCase={testCase}
        open={card.suggesting}
        onOpenChange={card.setSuggesting}
      />

      <Dialog open={card.confirmDelete} onOpenChange={card.setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete test case</DialogTitle>
            <DialogDescription>
              Delete &quot;{testCase.name}&quot;? It will also be removed from suites.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => card.setConfirmDelete(false)}>Cancel</Button>
            <Button variant="destructive" onClick={card.remove}>
              <Trash2 data-icon="inline-start" />
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
