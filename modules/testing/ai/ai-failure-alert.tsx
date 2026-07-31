"use client";

import { AlertTriangle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AiRequestError } from "@/lib/ai/client-error";

/**
 * An AI failure the reader can act on.
 *
 * "AI test draft generation failed" plus a category sends whoever is holding
 * the mouse to read server logs. The reason sentence names the property that
 * disqualified the request, which is usually the whole fix — and the code stays
 * visible for anyone correlating with a log line.
 */
export function AiFailureAlert({
  title,
  error,
}: {
  title: string;
  error: unknown;
}) {
  if (!error) return null;
  const requestError = error instanceof AiRequestError ? error : undefined;
  const message = error instanceof Error ? error.message : String(error);
  const explanation = requestError?.explanation;

  return (
    <Alert variant="destructive">
      <AlertTriangle />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="flex flex-col gap-1">
        <span>{explanation ?? message}</span>
        {requestError?.code ? (
          <span className="font-mono text-xs opacity-80">
            {requestError.code}
            {requestError.reasons.length > 0 ? ` · ${requestError.reasons.join(", ")}` : ""}
          </span>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
