import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { endpoints as endpointsTable } from "@/lib/db/schema";
import { decodeEndpointHeaders } from "@/lib/endpoints/persistence";
import type { EndpointConfig } from "@/lib/endpoints/types";
import { endpointDefinition } from "@/lib/testing/project-manifest/export";
import type { MockEndpoint } from "./mock-handler";

/**
 * Loads a team's live endpoint definitions for the in-app mock.
 *
 * Reading from the database rather than an exported file means the mock always
 * reflects the endpoints as they are now — importing a spec or editing a
 * response schema takes effect immediately, with no export step.
 *
 * Definitions pass through the same sanitiser the portable export uses, so the
 * mock can never serve evidence the export would have stripped.
 */
export async function loadTeamMockEndpoints(
  teamId: string,
  backendId: string
): Promise<MockEndpoint[]> {
  const rows = await db.query.endpoints.findMany({
    where: eq(endpointsTable.teamId, teamId),
    orderBy: (table, { asc }) => [asc(table.createdAt)],
  });

  return rows
    .filter((row) => (row.backendId ?? "") === backendId)
    .map((row) => {
      const config = {
        id: row.id,
        name: row.name,
        method: row.method,
        url: row.url,
        body: typeof row.body === "string" ? row.body : "",
        backendId: row.backendId ?? undefined,
        ...decodeEndpointHeaders(row.headers),
      } as EndpointConfig;
      const portable = endpointDefinition(config, backendId);
      // Re-attach the specification's documented examples. The portable export
      // strips them because a committed file must not carry values; the in-app
      // mock has no such constraint and a real example beats a synthesised one.
      const examples = new Map(
        (config.responseDefinitions ?? []).map((response) => [response.status, response.example])
      );
      return {
        ...portable,
        responses: portable.responses.map((response) => {
          const example = examples.get(response.status);
          return example ? { ...response, example } : response;
        }),
      };
    });
}
