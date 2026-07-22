import { ListChecks } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import type { BulkGenerationPlan } from "@/lib/testing/bulk-cases";

export function TestSuiteBulkResult({ result }: { result: BulkGenerationPlan }) {
  return (
    <Alert>
      <ListChecks />
      <AlertTitle>Bulk generation complete</AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Badge>{result.summary.generated} generated</Badge>
          <Badge variant="secondary">{result.summary.alreadyExisting} already existing</Badge>
          <Badge variant="outline">{result.summary.skipped} skipped</Badge>
        </div>
        <ul className="flex list-disc flex-col gap-1 pl-4">
          {result.endpoints.flatMap((endpoint) =>
            endpoint.skippedReasons.map((reason) => (
              <li key={`${endpoint.endpointId}:${reason}`}>
                {endpoint.endpointName}: {reason}
              </li>
            ))
          )}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
