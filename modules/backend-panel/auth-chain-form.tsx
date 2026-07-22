"use client";

import { useAccount } from "wagmi";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  KeyRound,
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
import {
  useAuthStore,
  type AuthStep,
  type AuthType,
} from "@/lib/stores/auth-store";
import { useAuthChain } from "./hooks/use-auth-flow";

/**
 * Editable auth chain (used for both wallet/SIWE and email-password flows):
 * ordered steps with placeholder-aware bodies, shared headers, token path.
 */
export function AuthChainForm({
  profileId,
  flow,
}: {
  profileId: string;
  flow: AuthType;
}) {
  const config = useAuthStore((s) => s.profiles[profileId].flows[flow]);
  const setFlow = useAuthStore((s) => s.setFlow);
  const resetFlow = useAuthStore((s) => s.resetFlow);
  const addStep = useAuthStore((s) => s.addStep);
  const { signIn, status, isConnected, needsWallet } = useAuthChain(
    profileId,
    flow
  );
  const busy = status !== null;

  return (
    <FieldGroup>
      <FieldDescription>
        Sign-in runs each step in order. Placeholders:{" "}
        <code className="font-mono">
          {"{{wallet}} {{signature}} {{chainId}} {{fingerprint}}"}
        </code>{" "}
        and <code className="font-mono">{"{{step1.data.nonce}}"}</code> — any
        field from an earlier step&apos;s response, by step order.
      </FieldDescription>

      <div className="flex flex-col gap-3">
        {config.steps.map((step, i) => (
          <StepEditor
            key={step.id}
            profileId={profileId}
            flow={flow}
            step={step}
            index={i}
            total={config.steps.length}
          />
        ))}
      </div>

      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => addStep(profileId, flow)}>
          <Plus data-icon="inline-start" />
          Add step
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          onClick={() => resetFlow(profileId, flow)}
        >
          <RotateCcw data-icon="inline-start" />
          Reset to defaults
        </Button>
      </div>

      <KeyValueEditor
        label="Headers (all steps)"
        entries={config.headers}
        onChange={(headers) => setFlow(profileId, flow, { headers })}
        addPlaceholder="x-header-name"
      />

      <Field>
        <FieldLabel htmlFor={`token-path-${flow}`}>
          Token path (last step&apos;s response)
        </FieldLabel>
        <Input
          id={`token-path-${flow}`}
          className="font-mono text-xs"
          value={config.tokenPath}
          onChange={(e) =>
            setFlow(profileId, flow, { tokenPath: e.target.value })
          }
        />
        <FieldDescription>
          Or click the token in the last step&apos;s response after signing
          in.
        </FieldDescription>
      </Field>

      <div className="flex flex-col gap-1.5">
        <Button onClick={signIn} disabled={busy} className="self-start">
          {busy ? (
            <Spinner data-icon="inline-start" />
          ) : flow === "siwe" ? (
            <PenLine data-icon="inline-start" />
          ) : (
            <KeyRound data-icon="inline-start" />
          )}
          {busy
            ? status
            : needsWallet && !isConnected
              ? "Connect wallet to sign in"
              : flow === "siwe"
                ? "Sign in with wallet"
                : "Sign in"}
        </Button>
        {needsWallet && isConnected ? <SigningIdentity /> : null}
      </div>
    </FieldGroup>
  );
}

/** Which wallet + chain the signature will come from — mismatches with the
 *  backend's expected chain are the top cause of verify failures. */
function SigningIdentity() {
  const { address, chain } = useAccount();
  if (!address) return null;
  return (
    <p className="font-mono text-[11px] text-muted-foreground">
      signing as {address.slice(0, 6)}…{address.slice(-4)} on{" "}
      {chain?.name ?? "unknown network"} ({chain?.id ?? "?"})
    </p>
  );
}

function StepEditor({
  profileId,
  flow,
  step,
  index,
  total,
}: {
  profileId: string;
  flow: AuthType;
  step: AuthStep;
  index: number;
  total: number;
}) {
  const updateStep = useAuthStore((s) => s.updateStep);
  const removeStep = useAuthStore((s) => s.removeStep);
  const moveStep = useAuthStore((s) => s.moveStep);
  const setFlow = useAuthStore((s) => s.setFlow);
  // The step's last response follows the step around (keyed by id), so
  // reordering steps reorders the shown responses too.
  const response = useAuthStore((s) => s.stepResponses[step.id]);
  const isLast = index === total - 1;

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
            onClick={() => moveStep(profileId, flow, step.id, -1)}
          >
            <ArrowUp />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Move step down"
            className="text-muted-foreground"
            disabled={isLast}
            onClick={() => moveStep(profileId, flow, step.id, 1)}
          >
            <ArrowDown />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Remove step ${step.name}`}
            className="text-muted-foreground hover:text-destructive"
            onClick={() => removeStep(profileId, flow, step.id)}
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
              onChange={(e) =>
                updateStep(profileId, flow, step.id, { name: e.target.value })
              }
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`step-path-${step.id}`}>Path</FieldLabel>
            <Input
              id={`step-path-${step.id}`}
              className="font-mono text-xs"
              value={step.path}
              onChange={(e) =>
                updateStep(profileId, flow, step.id, { path: e.target.value })
              }
            />
          </Field>
        </div>

        <KeyValueEditor
          label="Request body"
          entries={step.body}
          onChange={(body) => updateStep(profileId, flow, step.id, { body })}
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
            onCheckedChange={(sign) => updateStep(profileId, flow, step.id, { sign })}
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
                updateStep(profileId, flow, step.id, { messagePath: e.target.value })
              }
            />
          </Field>
        ) : null}

        {response !== undefined ? (
          <div className="flex flex-col gap-1">
            <p className="text-xs text-muted-foreground">
              Last response — reference fields as{" "}
              <code className="font-mono">{`{{step${index + 1}.<path>}}`}</code>
              {isLast ? "; click a value to set the token path" : ""}:
            </p>
            <ValueTree
              source={{ kind: "endpoint", sourceId: `__auth-step-${step.id}` }}
              data={response}
              includeBranches={false}
              onLeafClick={
                isLast
                  ? (leaf) => {
                      if (typeof leaf.value === "string") {
                        setFlow(profileId, flow, { tokenPath: leaf.path });
                      }
                    }
                  : undefined
              }
            />
          </div>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
}
