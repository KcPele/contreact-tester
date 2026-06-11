"use client";

import { useState } from "react";
import { FileSearch } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { useContractsStore } from "@/lib/stores/contracts-store";
import { decodeCalldata, type CalldataDecodeResult } from "@/lib/debug/calldata";
import { stringifyResult } from "@/components/contract/utils/format-result";
import { CHAINS, isSupportedChainId } from "@/lib/chains";

/** Paste calldata → decode against every registered ABI. */
export function CalldataDecoder({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const contracts = useContractsStore((s) => s.contracts);
  const [data, setData] = useState("");
  const [result, setResult] = useState<CalldataDecodeResult | null>(null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            Calldata decoder
          </DialogTitle>
          <DialogDescription>
            Paste hex calldata (from the frontend, an explorer, or the
            copy-calldata button) — decoded against every registered ABI.
          </DialogDescription>
        </DialogHeader>

        <Field>
          <FieldLabel htmlFor="calldata-input">Calldata</FieldLabel>
          <Textarea
            id="calldata-input"
            placeholder="0x…"
            className="max-h-48 min-h-24 w-full resize-y font-mono text-xs break-all"
            value={data}
            onChange={(e) => setData(e.target.value)}
          />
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
                  <span className="font-mono text-xs text-brass">
                    {match.signature}
                  </span>
                  <pre className="overflow-x-auto font-mono text-xs whitespace-pre-wrap break-all">
                    {stringifyResult(match.args)}
                  </pre>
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
      </DialogContent>
    </Dialog>
  );
}
