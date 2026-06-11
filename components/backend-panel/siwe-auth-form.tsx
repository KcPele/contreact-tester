"use client";

import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  PenLine,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { KeyValueEditor } from "@/components/shared/key-value-editor";
import { ValueTree } from "@/components/shared/value-tree";
import { useAuthStore, type AuthStep } from "@/lib/stores/auth-store";
import { useSiweAuth } from "./hooks/use-auth-flow";

export function SiweAuthForm() {
  const siwe = useAuthStore((s) => s.siwe);
  const setSiwe = useAuthStore((s) => s.setSiwe);
  const resetSiwe = useAuthStore((s) => s.resetSiwe);
  const addStep = useAuthStore((s) => s.addStep);
  const { signIn, status, isConnected } = useSiweAuth();
  const busy = status !== null;

  return (
    <FieldGroup>
      <FieldDescription>
        Sign-in runs each step in order. Placeholders:{" "}
        <code className="font-mono">
          {"{{wallet}} {{signature}} {{chainId}} {{fingerprint}}"}
        </code>{" "}
        and{" "}
        <code className="font-mono">{"{{step1.data.nonce}}"}</code> — any field
        from an earlier step&apos;s response, by step order.
      </FieldDescription>

      <div className="flex flex-col gap-3">
        {siwe.steps.map((step, i) => (
          <StepEditor
            key={step.id}
            step={step}
            index={i}
            total={siwe.steps.length}
          />
        ))}
      </div>

      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={addStep}>
          <Plus data-icon="inline-start" />
          Add step
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          onClick={resetSiwe}
        >
          <RotateCcw data-icon="inline-start" />
          Reset to defaults
        </Button>
      </div>

      <KeyValueEditor
        label="Headers (all steps)"
        entries={siwe.headers}
        onChange={(headers) => setSiwe({ headers })}
        addPlaceholder="x-header-name"
      />

      <Field>
        <FieldLabel htmlFor="siwe-token-path">
          Token path (last step&apos;s response)
        </FieldLabel>
        <Input
          id="siwe-token-path"
          className="font-mono text-xs"
          value={siwe.tokenPath}
          onChange={(e) => setSiwe({ tokenPath: e.target.value })}
        />
      </Field>

      <Button onClick={signIn} disabled={busy} className="self-start">
        {busy ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <PenLine data-icon="inline-start" />
        )}
        {busy
          ? status
          : isConnected
            ? "Sign in with wallet"
            : "Connect wallet to sign in"}
      </Button>
    </FieldGroup>
  );
}

function StepEditor({
  step,
  index,
  total,
}: {
  step: AuthStep;
  index: number;
  total: number;
}) {
  const updateStep = useAuthStore((s) => s.updateStep);
  const removeStep = useAuthStore((s) => s.removeStep);
  const moveStep = useAuthStore((s) => s.moveStep);
  // The step's last response follows the step around (keyed by id), so
  // reordering steps reorders the shown responses too.
  const response = useAuthStore((s) => s.stepResponses[step.id]);

  return (
    <Collapsible className="rounded-md border">
      <div className="flex items-center justify-between gap-2 px-2 py-1.5">
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="group flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
              {index + 1}
            </Badge>
            <span className="truncate text-sm font-medium">{step.name}</span>
            <span className="truncate font-mono text-[11px] text-muted-foreground">
              {step.path}
            </span>
            <ChevronDown className="ml-auto size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-data-open:rotate-180" />
          </button>
        </CollapsibleTrigger>
        <div className="flex shrink-0 items-center">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Move step up"
            className="text-muted-foreground"
            disabled={index === 0}
            onClick={() => moveStep(step.id, -1)}
          >
            <ArrowUp />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Move step down"
            className="text-muted-foreground"
            disabled={index === total - 1}
            onClick={() => moveStep(step.id, 1)}
          >
            <ArrowDown />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Remove step ${step.name}`}
            className="text-muted-foreground hover:text-destructive"
            onClick={() => removeStep(step.id)}
          >
            <Trash2 />
          </Button>
        </div>
      </div>

      <CollapsibleContent className="flex flex-col gap-3 border-t p-3">
        <div className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor={`step-name-${step.id}`}>Name</FieldLabel>
            <Input
              id={`step-name-${step.id}`}
              value={step.name}
              onChange={(e) => updateStep(step.id, { name: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`step-path-${step.id}`}>Path</FieldLabel>
            <Input
              id={`step-path-${step.id}`}
              className="font-mono text-xs"
              value={step.path}
              onChange={(e) => updateStep(step.id, { path: e.target.value })}
            />
          </Field>
        </div>

        <KeyValueEditor
          label="Request body"
          entries={step.body}
          onChange={(body) => updateStep(step.id, { body })}
          addPlaceholder="field name"
        />

        <div className="flex items-center justify-between gap-3 rounded-md border border-dashed px-3 py-2">
          <FieldLabel
            htmlFor={`step-sign-${step.id}`}
            className="text-xs text-muted-foreground"
          >
            Sign a message from this step&apos;s response
          </FieldLabel>
          <Switch
            id={`step-sign-${step.id}`}
            checked={step.sign}
            onCheckedChange={(sign) => updateStep(step.id, { sign })}
          />
        </div>
        {step.sign ? (
          <Field>
            <FieldLabel htmlFor={`step-msg-${step.id}`}>
              Message path in response
            </FieldLabel>
            <Input
              id={`step-msg-${step.id}`}
              className="font-mono text-xs"
              placeholder="data.messageToSign"
              value={step.messagePath}
              onChange={(e) =>
                updateStep(step.id, { messagePath: e.target.value })
              }
            />
          </Field>
        ) : null}

        {response !== undefined ? (
          <div className="flex flex-col gap-1">
            <p className="text-xs text-muted-foreground">
              Last response — reference fields as{" "}
              <code className="font-mono">{`{{step${index + 1}.<path>}}`}</code>
              :
            </p>
            <ValueTree
              source={{ kind: "endpoint", sourceId: `__auth-step-${step.id}` }}
              data={response}
              includeBranches={false}
            />
          </div>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
}
