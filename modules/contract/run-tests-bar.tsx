"use client";

import { useState } from "react";
import { Globe, Play, Square, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { CHAINS } from "@/lib/chains";
import {
  useContractRpcStore,
  validateRpcUrl,
} from "@/lib/stores/contract-rpc-store";
import type { SavedContract } from "@/modules/dashboard/types";

type RunTestsBarProps = {
  contract: SavedContract;
  running: boolean;
  enabledCount: number;
  hasWriteCases: boolean;
  allowWrites: boolean;
  onAllowWritesChange: (allow: boolean) => void;
  onRun: () => void;
  onCancel: () => void;
};

/** Run controls for contract tests: run/cancel, write opt-in, RPC target. */
export function RunTestsBar({
  contract,
  running,
  enabledCount,
  hasWriteCases,
  allowWrites,
  onAllowWritesChange,
  onRun,
  onCancel,
}: RunTestsBarProps) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-3">
        {running ? (
          <Button variant="outline" onClick={onCancel}>
            <Square data-icon="inline-start" />
            Cancel run
          </Button>
        ) : (
          <Button onClick={onRun} disabled={enabledCount === 0}>
            <Play data-icon="inline-start" />
            Run {enabledCount} {enabledCount === 1 ? "test" : "tests"}
          </Button>
        )}
        {running ? (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Spinner className="size-3.5" /> Running…
          </span>
        ) : null}
        {hasWriteCases ? (
          <div className="flex items-center gap-2">
            <Switch
              id="allow-writes"
              checked={allowWrites}
              onCheckedChange={onAllowWritesChange}
              disabled={running}
            />
            <FieldLabel htmlFor="allow-writes" className="font-normal">
              Allow real transactions
            </FieldLabel>
          </div>
        ) : null}
        <RpcOverrideControl contract={contract} />
      </div>
      {allowWrites ? (
        <p className="flex items-start gap-1.5 text-xs text-destructive">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
          Write cases will send real transactions through your connected wallet
          and cost gas. Simulation always runs first; a reverting simulation is
          never sent.
        </p>
      ) : null}
    </div>
  );
}

function RpcOverrideControl({ contract }: { contract: SavedContract }) {
  const override = useContractRpcStore((s) => s.overrides[contract.id]);
  const setOverride = useContractRpcStore((s) => s.setOverride);
  const clearOverride = useContractRpcStore((s) => s.clearOverride);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(override ?? "");
  const [error, setError] = useState<string | null>(null);

  const defaultHost = CHAINS[contract.chainId].chain.rpcUrls.default.http[0];
  const effective = override ?? defaultHost;

  function handleSave() {
    const invalid = validateRpcUrl(value);
    if (invalid) {
      setError(invalid);
      return;
    }
    setOverride(contract.id, value);
    setError(null);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="ml-auto">
          <Globe data-icon="inline-start" />
          <span className="max-w-40 truncate font-mono text-xs">
            {safeHost(effective)}
          </span>
          {override ? (
            <span className="text-[10px] text-muted-foreground">(override)</span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="flex w-80 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">RPC target</p>
          <p className="text-xs text-muted-foreground">
            Contract tests run against the chain default. Point at a local fork
            or virtual network instead — the URL is stored locally and only its
            host appears in reports.
          </p>
        </div>
        <Field>
          <FieldLabel htmlFor="rpc-override">Override URL</FieldLabel>
          <Input
            id="rpc-override"
            className="font-mono text-xs"
            placeholder="http://127.0.0.1:8545"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </Field>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={handleSave}>
            Save override
          </Button>
          {override ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                clearOverride(contract.id);
                setValue("");
                setOpen(false);
              }}
            >
              Clear
            </Button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
