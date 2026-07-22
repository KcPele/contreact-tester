"use client";

import { ExternalLink } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { DraggableValue } from "@/components/shared/draggable-value";
import { ValueTree } from "@/components/shared/value-tree";
import type { DecodedEvent } from "@/lib/debug/decode-logs";
import { CHAINS, type SupportedChainId } from "@/lib/chains";
import { cn } from "@/lib/utils";
import type { WriteStatus } from "./types";
import { formatResult } from "./utils/format-result";

export function ReadResult({
  result,
  error,
  resultKey,
}: {
  result: unknown;
  error: string | null;
  /** `${contractId}:${signature}` — makes the result draggable. */
  resultKey: string;
}) {
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Call failed</AlertTitle>
        <AlertDescription className="font-mono text-xs break-all">
          {error}
        </AlertDescription>
      </Alert>
    );
  }
  if (result === undefined) return null;

  // Structured results: per-field draggable tree. Scalars: one draggable chip.
  if (typeof result === "object" && result !== null) {
    return (
      <ValueTree
        source={{ kind: "contract", sourceId: resultKey }}
        data={result}
      />
    );
  }
  return (
    <DraggableValue
      source={{ kind: "contract", sourceId: resultKey, path: "" }}
      value={result}
      display={formatResult(result)}
    />
  );
}

const STATUS_LABEL: Record<WriteStatus, string> = {
  idle: "",
  switching: "Switching network…",
  simulating: "Simulating…",
  signing: "Awaiting wallet signature…",
  confirming: "Waiting for confirmation…",
  success: "Confirmed",
  error: "Failed",
};

export function WriteResult({
  status,
  hash,
  receiptStatus,
  events,
  error,
  chainId,
  resultKey,
}: {
  status: WriteStatus;
  hash?: `0x${string}`;
  receiptStatus?: "success" | "reverted";
  events?: DecodedEvent[];
  error?: string;
  chainId: SupportedChainId;
  resultKey: string;
}) {
  if (status === "idle") return null;
  const pending =
    status === "switching" ||
    status === "simulating" ||
    status === "signing" ||
    status === "confirming";
  const decodedEvents = (events ?? []).filter((e) => e.eventName);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {pending ? <Spinner className="size-4" /> : null}
        <Badge
          variant={status === "error" ? "destructive" : "secondary"}
          className={cn(
            status === "success" &&
              "border-success/40 bg-success/10 text-success"
          )}
        >
          {STATUS_LABEL[status]}
          {receiptStatus === "reverted" ? " — reverted" : ""}
        </Badge>
        {hash ? (
          <>
            <DraggableValue
              source={{ kind: "contract", sourceId: resultKey, path: "hash" }}
              value={hash}
              display={`${hash.slice(0, 10)}…${hash.slice(-8)}`}
            />
            <a
              href={CHAINS[chainId].explorerTxUrl(hash)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-brass underline-offset-4 hover:underline"
              aria-label="View on explorer"
            >
              <ExternalLink className="size-3" />
            </a>
          </>
        ) : null}
      </div>

      {decodedEvents.length > 0 ? (
        <div className="flex flex-col gap-1">
          <p className="text-xs text-muted-foreground">
            Decoded events — drag any value:
          </p>
          <ValueTree
            source={{ kind: "contract", sourceId: resultKey }}
            data={{
              events: decodedEvents.map((e) => ({
                event: e.eventName,
                contract: e.contractName,
                ...e.args,
              })),
            }}
          />
        </div>
      ) : null}

      {error ? (
        <Alert variant="destructive">
          <AlertDescription className="font-mono text-xs break-all">
            {error}
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
