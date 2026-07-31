import { validateTestingProjectManifestSync } from "@/lib/testing/project-manifest/validation";
import type { PortableEndpointDefinition } from "@/lib/testing/project-manifest";
import type { ExecutableApiTestCase } from "@/lib/testing/types";
import type { CoverageAnalysisSnapshot } from "./analysis-service";
import type { ValueFreeOperationMetadata } from "./coverage-evidence";

/**
 * Turns a stored testing project into the value-free metadata coverage
 * analysis accepts.
 *
 * The portable manifest is the right source precisely because of what it does
 * not contain: no base URL, no credentials, no examples, no request or response
 * samples. Deriving operation metadata from it means the AI evidence path
 * inherits those exclusions rather than restating them and eventually drifting.
 */

function operationMetadata(
  endpoint: PortableEndpointDefinition
): ValueFreeOperationMetadata {
  const documentedStatuses = [
    ...new Set(
      endpoint.responses
        .map((response) => Number(response.status.trim()))
        .filter((status) => Number.isInteger(status) && status >= 100 && status <= 599)
    ),
  ].sort((left, right) => left - right);

  return {
    endpointId: endpoint.id,
    operationId: null,
    method: endpoint.method,
    // The manifest stores a pathname only, but an empty or odd value would
    // fail the evidence schema, so it is normalised rather than assumed.
    path: endpoint.path.startsWith("/") ? endpoint.path : `/${endpoint.path}`,
    summary: endpoint.name.slice(0, 2_000),
    documentedStatuses,
    requiredParameters: endpoint.parameters
      .filter((parameter) => parameter.required && parameter.location !== "cookie")
      .map((parameter) => ({
        name: parameter.name,
        location: parameter.location,
        typed: parameter.schema !== undefined,
      })),
    // A committed project carries no tokens, so authentication is inferred
    // from the declared inputs rather than from a stored credential.
    authenticationRequired: endpoint.parameters.some(
      (parameter) =>
        parameter.location === "header" &&
        /^(authorization|x-api-key|api-key|x-auth-token)$/i.test(parameter.name)
    ),
  };
}

export function operationsFromProject(input: {
  teamId: string;
  backendId: string;
  manifest: unknown;
}): CoverageAnalysisSnapshot | null {
  // Stored JSON is re-validated: a row written by an older build must not reach
  // a prompt as an unchecked shape.
  const validated = validateTestingProjectManifestSync(input.manifest);
  if (!validated.ok) return null;
  const manifest = validated.manifest;
  if (manifest.backend.id !== input.backendId) return null;

  const endpointIds = new Set(manifest.endpoints.map((endpoint) => endpoint.id));
  return {
    teamId: input.teamId,
    backendId: input.backendId,
    operations: manifest.endpoints.map(operationMetadata),
    tests: manifest.testCases.filter((testCase) =>
      endpointIds.has(testCase.endpointId)
    ) as ExecutableApiTestCase[],
    suites: manifest.suites,
  };
}
