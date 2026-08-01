"use client";

import { ApiChecksPanel } from "./api-checks-panel";
import { FindingsPanel } from "./findings-panel";
import { PersonasPanel } from "./personas-panel";
import { useSecurity } from "./use-security";

/**
 * Specialised checks over evidence this browser already has.
 *
 * Nothing here sends a request. That is the deliberate line: an active scanner
 * pointed at an API by somebody who has not thought about it is how a testing
 * tool causes an incident, so the categories that genuinely need probing are
 * covered by the persona matrix, where the expected boundary is stated first.
 */
export function SecurityView({ backendId }: { backendId: string }) {
  const security = useSecurity(backendId);

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-labelledby="security-title">
      <div>
        <h2 id="security-title" className="font-heading text-xl font-semibold">
          Security
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          OWASP API categories read from your documentation and past runs, an authorisation
          matrix that runs the same suite as each identity, and findings imported from tools that
          read contract source.
        </p>
      </div>

      <ApiChecksPanel report={security.apiChecks} />
      <PersonasPanel matrix={security.matrix} report={security.personaReport} />
      <FindingsPanel
        findings={security.findings}
        gate={security.gate}
        error={security.importError}
        onImport={security.importScan}
        onTriage={security.triage}
      />
    </section>
  );
}
