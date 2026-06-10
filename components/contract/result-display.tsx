"use client";

import { ExternalLink } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { CHAINS, type SupportedChainId } from "@/lib/chains";
import { cn } from "@/lib/utils";
import type { WriteStatus } from "./types";
import { formatResult } from "./utils/format-result";

export function ReadResult({
  result,
  error,
}: {
  result: unknown;
  error: string | null;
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
  return (
    <pre className="overflow-x-auto rounded-md bg-muted px-3 py-2 font-mono text-xs whitespace-pre-wrap break-all">
      {formatResult(result)}
    </pre>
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
  error,
  chainId,
}: {
  status: WriteStatus;
  hash?: `0x${string}`;
  receiptStatus?: "success" | "reverted";
  error?: string;
  chainId: SupportedChainId;
}) {
  if (status === "idle") return null;
  const pending =
    status === "switching" ||
    status === "simulating" ||
    status === "signing" ||
    status === "confirming";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 text-sm">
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
          <a
            href={CHAINS[chainId].explorerTxUrl(hash)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-mono text-xs text-brass underline-offset-4 hover:underline"
          >
            {hash.slice(0, 10)}…{hash.slice(-8)}
            <ExternalLink className="size-3" />
          </a>
        ) : null}
      </div>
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
