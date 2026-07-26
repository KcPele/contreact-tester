"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel, FieldSet, FieldLegend } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ApiTestEnvironment } from "@/lib/testing/types";
import { useTestEnvironmentEditor } from "./test-environment-editor-hook";

export function TestEnvironmentEditorDialog({
  backendId,
  environment,
  open,
  onOpenChange,
}: {
  backendId: string;
  environment: ApiTestEnvironment | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const editor = useTestEnvironmentEditor(
    backendId,
    environment,
    () => onOpenChange(false)
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{environment ? "Edit environment" : "Add environment"}</DialogTitle>
          <DialogDescription>
            Public values are stored locally. Secrets are represented only by runtime references.
          </DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field data-invalid={editor.errors.length > 0}>
            <FieldLabel htmlFor="environment-name">Name</FieldLabel>
            <Input
              id="environment-name"
              value={editor.draft.name}
              onChange={(event) => editor.setName(event.target.value)}
              aria-invalid={editor.errors.length > 0}
              placeholder="Staging"
            />
            <FieldError errors={editor.errors.map((message) => ({ message }))} />
          </Field>

          <FieldSet>
            <div className="flex items-center justify-between gap-3">
              <FieldLegend>Public variables</FieldLegend>
              <Button type="button" variant="outline" size="sm" onClick={editor.addVariable}>
                <Plus data-icon="inline-start" /> Add variable
              </Button>
            </div>
            {editor.draft.variables.map((variable) => (
              <div key={variable.id} className="grid gap-2 sm:grid-cols-2">
                <Input
                  aria-label="Variable name"
                  value={variable.name}
                  onChange={(event) => editor.updateVariable(variable.id, { name: event.target.value })}
                  placeholder="baseUrl"
                />
                <Input
                  aria-label={`Value for ${variable.name || "variable"}`}
                  value={variable.value}
                  onChange={(event) => editor.updateVariable(variable.id, { value: event.target.value })}
                  placeholder="https://staging.example.com"
                />
                <Button type="button" variant="ghost" size="sm" className="sm:col-span-2 sm:justify-self-end" onClick={() => editor.removeVariable(variable.id)} aria-label={`Remove ${variable.name || "variable"}`}>
                  <Trash2 />
                </Button>
              </div>
            ))}
          </FieldSet>

          <FieldSet>
            <div className="flex items-center justify-between gap-3">
              <FieldLegend>Secret references</FieldLegend>
              <Button type="button" variant="outline" size="sm" onClick={editor.addSecretReference}>
                <Plus data-icon="inline-start" /> Add reference
              </Button>
            </div>
            {editor.draft.secretReferences.map((secret) => (
              <div key={secret.id} className="grid gap-2 sm:grid-cols-2">
                <Input
                  aria-label="Secret variable name"
                  value={secret.name}
                  onChange={(event) => editor.updateSecretReference(secret.id, { name: event.target.value })}
                  placeholder="apiKey"
                />
                <Select value={secret.source} onValueChange={(source: "runtime" | "backend-token") => editor.updateSecretReference(secret.id, { source })}>
                  <SelectTrigger aria-label={`Source for ${secret.name || "secret"}`}><SelectValue /></SelectTrigger>
                  <SelectContent><SelectGroup>
                    <SelectItem value="runtime">Runtime</SelectItem>
                    <SelectItem value="backend-token">Backend token</SelectItem>
                  </SelectGroup></SelectContent>
                </Select>
                <Input
                  aria-label={`Reference for ${secret.name || "secret"}`}
                  value={secret.reference}
                  onChange={(event) => editor.updateSecretReference(secret.id, { reference: event.target.value })}
                  placeholder="vault/staging/api-key"
                />
                <Button type="button" variant="ghost" size="sm" className="sm:col-span-2 sm:justify-self-end" onClick={() => editor.removeSecretReference(secret.id)} aria-label={`Remove ${secret.name || "secret"}`}>
                  <Trash2 />
                </Button>
              </div>
            ))}
          </FieldSet>
        </FieldGroup>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="button" onClick={editor.save}>Save environment</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
