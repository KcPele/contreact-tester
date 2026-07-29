"use client";

import { BookOpen, ClipboardCopy, Fuel, PenLine } from "lucide-react";
import { toast } from "sonner";
import { encodeFunctionData, type Abi } from "viem";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { SavedContract } from "@/modules/dashboard/types";
import { useGasEstimate } from "./hooks/use-gas-estimate";
import { useInputState } from "./hooks/use-input-state";
import { useReadCall } from "./hooks/use-read-call";
import { useWriteCall } from "./hooks/use-write-call";
import { ParamField } from "./param-field";
import { ReadResult, WriteResult } from "./result-display";
import { SaveAsTestButton } from "./save-as-test-button";
import type { FunctionMeta } from "./types";
import { VALUE_FIELD_PATH } from "./types";

type FunctionCardProps = {
  contract: SavedContract;
  meta: FunctionMeta;
};

export function FunctionCard({ contract, meta }: FunctionCardProps) {
  const state = useInputState(contract.id, meta);
  const isRead = meta.kind === "read";

  return (
    <div className="flex flex-col gap-4 px-1 pb-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {isRead ? (
          <BookOpen className="size-3.5" />
        ) : (
          <PenLine className="size-3.5" />
        )}
        <span className="font-mono">{meta.signature}</span>
        {meta.payable ? <Badge variant="outline">payable</Badge> : null}
      </div>

      {state.descriptors.map((descriptor) => (
        <ParamField key={descriptor.path} descriptor={descriptor} state={state} />
      ))}

      {meta.payable ? (
        <Field data-invalid={state.nativeAmountError ? true : undefined}>
          <FieldLabel htmlFor={state.keyFor(VALUE_FIELD_PATH)}>
            Value{" "}
            <Badge variant="outline" className="font-mono text-[10px]">
              native token
            </Badge>
          </FieldLabel>
          <Input
            id={state.keyFor(VALUE_FIELD_PATH)}
            placeholder="0.0"
            className="font-mono text-xs"
            value={state.getValue(VALUE_FIELD_PATH)}
            onChange={(e) => state.setValue(VALUE_FIELD_PATH, e.target.value)}
          />
          {state.nativeAmountError ? (
            <FieldError>{state.nativeAmountError}</FieldError>
          ) : null}
        </Field>
      ) : null}

      {isRead ? (
        <ReadAction contract={contract} meta={meta} state={state} />
      ) : (
        <WriteAction contract={contract} meta={meta} state={state} />
      )}
    </div>
  );
}

function ReadAction({
  contract,
  meta,
  state,
}: FunctionCardProps & { state: ReturnType<typeof useInputState> }) {
  const call = useReadCall(
    contract.id,
    contract.address,
    contract.abi,
    contract.chainId,
    meta
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          disabled={!state.allValid || call.isLoading}
          onClick={() => call.query(state.buildArgs())}
        >
          {call.isLoading ? <Spinner data-icon="inline-start" /> : null}
          Query
        </Button>
        <SaveAsTestButton contract={contract} meta={meta} state={state} />
      </div>
      <ReadResult
        result={call.result}
        error={call.error}
        resultKey={call.resultKey}
      />
    </div>
  );
}

function WriteAction({
  contract,
  meta,
  state,
}: FunctionCardProps & { state: ReturnType<typeof useInputState> }) {
  const call = useWriteCall(
    contract.id,
    contract.address,
    contract.abi,
    contract.chainId,
    meta
  );
  const gas = useGasEstimate(
    contract.address,
    contract.abi,
    contract.chainId,
    meta
  );
  const pending =
    call.status === "switching" ||
    call.status === "simulating" ||
    call.status === "signing" ||
    call.status === "confirming";

  async function copyCalldata() {
    try {
      const data = encodeFunctionData({
        abi: contract.abi as Abi,
        functionName: meta.fn.name,
        args: state.buildArgs(),
      });
      await navigator.clipboard.writeText(data);
      toast.success("Calldata copied to clipboard.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={!state.allValid || pending}
          onClick={() =>
            call.write(state.buildArgs(), state.buildNativeValue())
          }
        >
          {pending ? <Spinner data-icon="inline-start" /> : null}
          {call.isConnected ? "Write" : "Connect wallet to write"}
        </Button>
        <Button
          variant="outline"
          disabled={!state.allValid || gas.isLoading}
          onClick={() =>
            gas.estimate({
              args: state.buildArgs(),
              value: state.buildNativeValue(),
            })
          }
        >
          {gas.isLoading ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <Fuel data-icon="inline-start" />
          )}
          Estimate gas
        </Button>
        <Button
          variant="ghost"
          disabled={!state.allValid}
          onClick={copyCalldata}
        >
          <ClipboardCopy data-icon="inline-start" />
          Copy calldata
        </Button>
        <SaveAsTestButton contract={contract} meta={meta} state={state} />
      </div>
      {gas.result ? (
        <dl className="flex items-center gap-4 rounded-md bg-muted px-3 py-2 font-mono text-xs">
          <div className="flex items-baseline gap-1.5">
            <dt className="text-muted-foreground">gas</dt>
            <dd>{gas.result.gas.toLocaleString()}</dd>
          </div>
          <div className="flex items-baseline gap-1.5">
            <dt className="text-muted-foreground">price</dt>
            <dd>{gas.result.gasPriceGwei} gwei</dd>
          </div>
          <div className="flex items-baseline gap-1.5">
            <dt className="text-muted-foreground">≈ cost</dt>
            <dd className="text-brass">
              {gas.result.cost} {gas.result.symbol}
            </dd>
          </div>
        </dl>
      ) : null}
      {gas.error ? (
        <p className="font-mono text-xs break-all text-destructive">
          Gas estimate failed: {gas.error}
        </p>
      ) : null}
      <WriteResult
        status={call.status}
        hash={call.outcome.hash}
        receiptStatus={call.outcome.receiptStatus}
        events={call.outcome.events}
        error={call.outcome.error}
        chainId={contract.chainId}
        resultKey={`${contract.id}:${meta.signature}`}
      />
    </div>
  );
}
