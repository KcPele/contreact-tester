"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Download,
  FileJson,
  PackageOpen,
  ServerCog,
  ShieldCheck,
  Terminal,
  Upload,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CiInstructions } from "./ci-instructions";
import { MockServerPanel } from "./mock-server-panel";
import { Badge } from "@/components/ui/badge";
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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { TestingProjectConflictPolicy } from "@/lib/testing/project-manifest";
import { useProjectManifestTransfer } from "./use-project-manifest-transfer";

const entityLabels = {
  endpoint: "Endpoint",
  testCase: "Test case",
  suite: "Suite",
  workflow: "Workflow",
  environment: "Environment",
  dataTable: "Data table",
  contract: "Contract",
  contractTestCase: "Contract test",
  contractSuite: "Contract suite",
} as const;

const policyDescriptions: Record<TestingProjectConflictPolicy, string> = {
  skip: "Preserve every existing definition and add only new IDs.",
  replace: "Replace colliding definitions with their portable versions.",
  rename: "Keep existing definitions and import collisions under stable new IDs.",
};

function PreviewList({
  preview,
}: {
  preview: NonNullable<ReturnType<typeof useProjectManifestTransfer>["preview"]>;
}) {
  const counts = useMemo(() => Object.fromEntries(
    ["add", "skip", "replace", "rename"].map((action) => [
      action,
      preview.actions.filter((item) => item.action === action).length,
    ])
  ) as Record<"add" | "skip" | "replace" | "rename", number>, [preview]);
  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-muted/30 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto font-medium">Dry-run preview</p>
        {Object.entries(counts).map(([action, count]) => count > 0 && (
          <Badge key={action} variant={action === "replace" ? "destructive" : "outline"}>
            {count} {action}
          </Badge>
        ))}
      </div>
      <ScrollArea className="h-48 rounded-lg border bg-background">
        <ul className="divide-y pr-2">
          {preview.actions.map((action) => (
            <li key={`${action.entity}:${action.sourceId}`} className="flex gap-3 px-3 py-2.5">
              <Badge variant="secondary">{action.action}</Badge>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {entityLabels[action.entity]} · {action.sourceId}
                </p>
                {action.targetId !== action.sourceId && (
                  <p className="truncate text-xs text-muted-foreground">
                    Imports as {action.targetId}
                  </p>
                )}
                {action.reason && (
                  <p className="text-xs text-muted-foreground">{action.reason}</p>
                )}
              </div>
            </li>
          ))}
        </ul>
      </ScrollArea>
    </div>
  );
}

export function ProjectManifestDialog({
  backendId,
  disabled = false,
}: {
  backendId: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("export");
  const transfer = useProjectManifestTransfer(backendId);
  const counts = transfer.exportCounts;

  function closeDialog(): void {
    setOpen(false);
    transfer.resetImport();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) transfer.resetImport();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" className="w-full lg:w-auto" disabled={disabled}>
          <PackageOpen data-icon="inline-start" /> Project
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="px-4 pt-4 pr-12">
          <DialogTitle className="text-xl">Portable testing project</DialogTitle>
          <DialogDescription>
            Move this backend&apos;s definitions between workspaces without carrying runtime evidence or credentials.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col gap-4">
          <TabsList className="mx-4 w-[calc(100%-2rem)]">
            <TabsTrigger value="export"><Download /> Export</TabsTrigger>
            <TabsTrigger value="import"><Upload /> Import</TabsTrigger>
            <TabsTrigger value="ci"><Terminal /> Run in CI</TabsTrigger>
            <TabsTrigger value="mock"><ServerCog /> Mock</TabsTrigger>
          </TabsList>
          {/* A plain overflow container rather than Radix ScrollArea: the
              latter wraps children in a display:table element that sizes to
              content, which fought the dialog's flex height and prevented
              scrolling entirely. */}
          <div className="min-h-0 flex-1 overflow-y-auto px-4">
            <TabsContent value="export" className="flex flex-col gap-4 pb-4">
              <Alert>
                <ShieldCheck />
                <AlertTitle>Portable by design</AlertTitle>
                <AlertDescription>
                  Includes endpoint schemas, tests, suites, workflows, environments, and data tables. Excludes base URLs, auth tokens, secret values, runs, AI data, and request/response samples.
                </AlertDescription>
              </Alert>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {Object.entries(counts).map(([label, count]) => (
                  <div key={label} className="rounded-lg border bg-muted/30 p-3">
                    <p className="text-2xl font-semibold tabular-nums">{count}</p>
                    <p className="text-xs text-muted-foreground capitalize">
                      {label.replace(/([A-Z])/g, " $1")}
                    </p>
                  </div>
                ))}
              </div>
              {transfer.errors.length > 0 && (
                <Alert variant="destructive">
                  <AlertTriangle />
                  <AlertTitle>Export needs attention</AlertTitle>
                  <AlertDescription>{transfer.errors[0].message}</AlertDescription>
                </Alert>
              )}
              <Button onClick={() => void transfer.exportProject()} disabled={transfer.busy}>
                <Download data-icon="inline-start" />
                {transfer.busy ? "Preparing…" : "Download JSON manifest"}
              </Button>
            </TabsContent>

            <TabsContent value="ci">
              <CiInstructions fileName={transfer.filename || "testing-project.json"} />
            </TabsContent>
            <TabsContent value="mock" className="pb-4">
              <MockServerPanel backendId={backendId} />
            </TabsContent>
            <TabsContent value="import" className="flex flex-col gap-4 pb-4">
              <Field>
                <FieldLabel htmlFor="testing-project-file">Project manifest</FieldLabel>
                <Input
                  id="testing-project-file"
                  type="file"
                  accept="application/json,.json"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void transfer.loadFile(file);
                    event.target.value = "";
                  }}
                />
                <FieldDescription>
                  Untrusted JSON is bounded, digest-checked, and validated before preview.
                </FieldDescription>
              </Field>

              <Field>
                <FieldLabel htmlFor="testing-project-policy">ID conflicts</FieldLabel>
                <Select
                  value={transfer.conflictPolicy}
                  onValueChange={(value) => transfer.changeConflictPolicy(
                    value as TestingProjectConflictPolicy
                  )}
                >
                  <SelectTrigger id="testing-project-policy" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="skip">Skip existing (recommended)</SelectItem>
                    <SelectItem value="replace">Replace existing</SelectItem>
                    <SelectItem value="rename">Import with new IDs</SelectItem>
                  </SelectContent>
                </Select>
                <FieldDescription>{policyDescriptions[transfer.conflictPolicy]}</FieldDescription>
              </Field>

              {transfer.filename && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <FileJson className="size-4" />
                  <span className="truncate">{transfer.filename}</span>
                  {transfer.busy && <span className="ml-auto">Validating…</span>}
                </div>
              )}
              {transfer.errors.length > 0 && (
                <Alert variant="destructive">
                  <AlertTriangle />
                  <AlertTitle>Manifest rejected</AlertTitle>
                  <AlertDescription>
                    <ul className="mt-1 list-disc space-y-1 pl-4">
                      {transfer.errors.slice(0, 20).map((error, index) => (
                        <li key={`${error.path}:${index}`}>
                          <span className="font-medium">{error.path}:</span> {error.message}
                        </li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}
              {transfer.preview && <PreviewList preview={transfer.preview} />}
              {transfer.conflictPolicy === "replace" && transfer.preview && (
                <Alert variant="destructive">
                  <AlertTriangle />
                  <AlertTitle>Replacement removes local request samples</AlertTitle>
                  <AlertDescription>
                    Portable definitions never contain raw bodies, headers, base URLs, or secret locators. Replaced definitions will use portable paths and runtime secret aliases.
                  </AlertDescription>
                </Alert>
              )}
            </TabsContent>
          </div>
        </Tabs>

        <Separator />
        <DialogFooter className="m-0 shrink-0">
          <Button variant="outline" onClick={closeDialog}>Close</Button>
          {tab === "import" && (
            <Button
              onClick={() => void transfer.applyImport().then((applied) => {
                if (applied) closeDialog();
              })}
              disabled={!transfer.preview || transfer.busy}
              variant={transfer.conflictPolicy === "replace" ? "destructive" : "default"}
            >
              <Upload data-icon="inline-start" />
              Confirm and apply import
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
