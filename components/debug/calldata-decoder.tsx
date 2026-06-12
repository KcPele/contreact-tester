"use client";

import { useEffect, useState } from "react";
import { FileSearch } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { DropTarget } from "@/components/shared/dnd-wrappers";
import { ValueTree } from "@/components/shared/value-tree";
import { useContractsStore } from "@/lib/stores/contracts-store";
import { decodeCalldata, type CalldataDecodeResult } from "@/lib/debug/calldata";
import { CHAINS, isSupportedChainId } from "@/lib/chains";
import { registerDebugDropHandler } from "@/lib/debug/drop-registry";
import { stringifyBoundValue } from "@/lib/bindings/sources";

const PANEL_KIND = "calldata-decoder";

/** Panel content: calldata → decode against every registered ABI. */
export function CalldataDecoderContent() {
  const contracts = useContractsStore((s) => s.contracts);
  const [data, setData] = useState("");
  const [result, setResult] = useState<CalldataDecodeResult | null>(null);

  useEffect(() => {
    return registerDebugDropHandler(PANEL_KIND, (field, value) => {
      if (field === "data") setData(stringifyBoundValue(value));
    });
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-muted-foreground">
        Paste hex calldata or drag a value from a response — decoded against
        every registered ABI.
      </p>

      <Field>
        <FieldLabel htmlFor="calldata-input">Calldata</FieldLabel>
        <DropTarget targetKey={`debug:${PANEL_KIND}:data`}>
          <Textarea
            id="calldata-input"
            placeholder="0x…"
            className="max-h-48 min-h-24 w-full resize-y font-mono text-xs break-all"
            value={data}
            onChange={(e) => setData(e.target.value)}
          />
        </DropTarget>
      </Field>

      <Button
        className="self-start"
        disabled={!data.trim()}
        onClick={() => setResult(decodeCalldata(data, contracts))}
      >
        <FileSearch data-icon="inline-start" />
        Decode
      </Button>

      {result ? (
        result.ok ? (
          <div className="flex flex-col gap-3">
            {result.matches.map((match, i) => (
              <div
                key={i}
                className="flex min-w-0 flex-col gap-2 overflow-hidden rounded-md border bg-muted p-3"
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium">{match.contractName}</span>
                  {isSupportedChainId(match.chainId) ? (
                    <Badge variant="outline">
                      {CHAINS[match.chainId].label}
                    </Badge>
                  ) : null}
                </div>
                <span className="font-mono wrap-break-word text-xs text-brass">
                  {match.signature}
                </span>
                <ValueTree
                  source={{
                    kind: "contract",
                    sourceId: `calldata-decoder:${i}`,
                  }}
                  data={match.args}
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3">
            <p className="text-xs text-destructive">{result.error}</p>
            <p className="pt-1 font-mono text-xs text-muted-foreground">
              selector: {result.selector}
            </p>
          </div>
        )
      ) : null}
    </div>
  );
}
