import { basename } from "node:path";
import type { ApiTestCase } from "@/lib/testing/types";
import type { TestingProjectContent } from "@/lib/testing/project-manifest";
import { entityFileName } from "./project-directory";

/**
 * Narrowing a run without changing its meaning.
 *
 * Both mechanisms preserve relative order, so a shard or a filtered set behaves
 * exactly like the full run with cases removed — never reordered.
 */

export type Shard = { index: number; total: number };

export function parseShard(value: string): Shard | undefined {
  const match = /^(\d+)\/(\d+)$/.exec(value.trim());
  if (!match) return undefined;
  const index = Number.parseInt(match[1], 10);
  const total = Number.parseInt(match[2], 10);
  if (total < 1 || index < 1 || index > total) return undefined;
  return { index, total };
}

/**
 * Round-robin rather than contiguous blocks: adjacent cases in a manifest tend
 * to hit the same endpoint and cost the same, so striping balances shards
 * better than slicing does.
 */
export function applyShard(
  cases: readonly ApiTestCase[],
  shard: Shard
): ApiTestCase[] {
  return cases.filter((_case, position) => position % shard.total === shard.index - 1);
}

/**
 * Selects the cases affected by a set of changed files.
 *
 * A changed endpoint file selects every case targeting that endpoint; a changed
 * test file selects that case directly. Anything else changing (project.json,
 * environments, suites) is treated as "cannot narrow safely" and the full set
 * runs — failing open is the only defensible default for a merge gate.
 */
export function selectAffected(
  content: TestingProjectContent,
  cases: readonly ApiTestCase[],
  changedPaths: readonly string[]
): { cases: ApiTestCase[]; narrowed: boolean } {
  const endpointFiles = new Map(
    content.endpoints.map((endpoint) => [entityFileName(endpoint.id), endpoint.id])
  );
  const testFiles = new Map(
    content.testCases.map((testCase) => [entityFileName(testCase.id), testCase.id])
  );

  const endpointIds = new Set<string>();
  const testCaseIds = new Set<string>();
  let unrecognized = false;

  for (const path of changedPaths) {
    const name = basename(path);
    if (!name.endsWith(".json")) continue;
    const endpointId = path.includes("/endpoints/") ? endpointFiles.get(name) : undefined;
    const testCaseId = path.includes("/tests/") ? testFiles.get(name) : undefined;
    if (endpointId) {
      endpointIds.add(endpointId);
      continue;
    }
    if (testCaseId) {
      testCaseIds.add(testCaseId);
      continue;
    }
    unrecognized = true;
  }

  if (unrecognized || (endpointIds.size === 0 && testCaseIds.size === 0)) {
    return { cases: [...cases], narrowed: false };
  }

  return {
    cases: cases.filter(
      (testCase) => testCaseIds.has(testCase.id) || endpointIds.has(testCase.endpointId)
    ),
    narrowed: true,
  };
}
