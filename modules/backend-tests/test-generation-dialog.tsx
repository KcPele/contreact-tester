"use client";

import { useMemo, useState } from "react";
import { AlertCircle, RotateCcw, WandSparkles } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Switch } from "@/components/ui/switch";
import type { EndpointConfig } from "@/lib/endpoints/types";
import {
  generateComprehensiveCases,
  type ComprehensiveGenerationResult,
} from "@/lib/testing/comprehensive-cases";
import type { ComprehensiveCaseCategory } from "@/lib/testing/comprehensive-cases";
import type { GenerationCategory } from "@/lib/testing/generation/types";
import { TestGenerationCategoryFields } from "./test-generation-category-fields";
import {
  buildComprehensiveGenerationOptions,
  defaultGenerationForm,
  type TestGenerationForm,
} from "./test-generation-model";

function freshForm(): TestGenerationForm {
  return {
    ...defaultGenerationForm,
    caseCategories: { ...defaultGenerationForm.caseCategories },
    valueCategories: { ...defaultGenerationForm.valueCategories },
  };
}

export function TestGenerationDialog({
  endpoint,
  hasAuthentication,
  open,
  onOpenChange,
  onGenerate,
}: {
  endpoint: EndpointConfig;
  hasAuthentication: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onGenerate: (result: ComprehensiveGenerationResult) => void;
}) {
  const [form, setForm] = useState<TestGenerationForm>(freshForm);
  const preview = useMemo(() => generateComprehensiveCases(
    endpoint,
    buildComprehensiveGenerationOptions(form, hasAuthentication)
  ), [endpoint, form, hasAuthentication]);

  function setCaseCategory(category: ComprehensiveCaseCategory, enabled: boolean) {
    setForm((current) => ({
      ...current,
      caseCategories: { ...current.caseCategories, [category]: enabled },
    }));
  }

  function setValueCategory(category: GenerationCategory, enabled: boolean) {
    setForm((current) => ({
      ...current,
      valueCategories: { ...current.valueCategories, [category]: enabled },
    }));
  }

  function generate() {
    onGenerate(preview);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl pb-0">
        <DialogHeader>
          <DialogTitle>Generate comprehensive tests</DialogTitle>
          <DialogDescription>
            Create deterministic cases from this endpoint&apos;s OpenAPI schemas. Mutation cases stay disabled until reviewed unless you explicitly enable them below.
          </DialogDescription>
        </DialogHeader>

        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field>
              <FieldLabel htmlFor={`generation-seed-${endpoint.id}`}>Replay seed</FieldLabel>
              <Input
                id={`generation-seed-${endpoint.id}`}
                value={form.seed}
                onChange={(event) => setForm((current) => ({ ...current, seed: event.target.value }))}
              />
              <FieldDescription>Store this seed to reproduce generated values.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor={`generation-max-${endpoint.id}`}>Maximum cases</FieldLabel>
              <NumberInput
                id={`generation-max-${endpoint.id}`}
                min={1}
                max={250}
                value={form.maxCases ?? ""}
                onValueChange={(maxCases) => setForm((current) => ({ ...current, maxCases }))}
              />
              <FieldDescription>Hard ceiling: 250 cases per endpoint.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor={`generation-time-${endpoint.id}`}>Latency budget (ms)</FieldLabel>
              <NumberInput
                id={`generation-time-${endpoint.id}`}
                min={1}
                value={form.responseTimeLimitMs ?? ""}
                onValueChange={(responseTimeLimitMs) => setForm((current) => ({
                  ...current,
                  responseTimeLimitMs,
                }))}
              />
              <FieldDescription>Added to every generated case.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor={`generation-payload-${endpoint.id}`}>Payload budget (bytes)</FieldLabel>
              <NumberInput
                id={`generation-payload-${endpoint.id}`}
                min={1}
                value={form.payloadSizeLimitBytes ?? ""}
                onValueChange={(payloadSizeLimitBytes) => setForm((current) => ({
                  ...current,
                  payloadSizeLimitBytes,
                }))}
              />
              <FieldDescription>Uses exact raw response bytes when available.</FieldDescription>
            </Field>
          </div>

          <Field>
            <FieldLabel htmlFor={`generation-statuses-${endpoint.id}`}>Allowed rejection statuses</FieldLabel>
            <Input
              id={`generation-statuses-${endpoint.id}`}
              value={form.negativeStatuses}
              placeholder="400, 404, 409, 415, 422"
              onChange={(event) => setForm((current) => ({
                ...current,
                negativeStatuses: event.target.value,
              }))}
            />
            <FieldDescription>
              Comma-separated statuses treated as correct rejection for invalid inputs. Unexpected 5xx responses are still rejected.
            </FieldDescription>
          </Field>

          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor={`generation-enable-${endpoint.id}`}>Enable mutation cases immediately</FieldLabel>
              <FieldDescription>
                Leave off to review invalid, state-changing, or high-volume cases before they can run.
              </FieldDescription>
            </FieldContent>
            <Switch
              id={`generation-enable-${endpoint.id}`}
              checked={form.enableMutationCases}
              onCheckedChange={(enableMutationCases) => setForm((current) => ({
                ...current,
                enableMutationCases,
              }))}
            />
          </Field>

          <TestGenerationCategoryFields
            caseCategories={form.caseCategories}
            valueCategories={form.valueCategories}
            onCaseCategoryChange={setCaseCategory}
            onValueCategoryChange={setValueCategory}
          />

          <section aria-label="Generation preview" className="flex flex-col gap-2 rounded-lg border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">Preview</span>
              <Badge variant="secondary">{preview.cases.length} cases</Badge>
              <Badge variant="outline">{preview.generatedValueCount} schema values</Badge>
              <Badge variant="outline">{preview.skipped.length} skips</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Seed <span className="font-mono">{preview.seed}</span>. Generated cases are idempotent and update untouched generated definitions instead of duplicating them.
            </p>
          </section>

          {preview.skipped.length > 0 ? (
            <Alert>
              <AlertCircle />
              <AlertTitle>{preview.truncated ? "Preview reached its limit" : "Some cases are not representable"}</AlertTitle>
              <AlertDescription>
                {preview.skipped.slice(0, 4).map((item) => item.reason).join(" ")}
                {preview.skipped.length > 4 ? ` ${preview.skipped.length - 4} more skip reasons will remain visible after generation.` : ""}
              </AlertDescription>
            </Alert>
          ) : null}
        </FieldGroup>

        <DialogFooter className="sticky bottom-0">
          <Button variant="outline" onClick={() => setForm(freshForm())}>
            <RotateCcw data-icon="inline-start" />
            Reset
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={generate} disabled={preview.cases.length === 0}>
            <WandSparkles data-icon="inline-start" />
            Generate {preview.cases.length} cases
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
