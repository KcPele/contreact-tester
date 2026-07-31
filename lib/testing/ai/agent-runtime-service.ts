import "server-only";

import { AiGatewayError } from "@/lib/ai/errors";
import { OpenRouterClient } from "@/lib/ai/openrouter/client";
import { readOpenRouterConfiguration } from "@/lib/ai/openrouter/config";
import type { SupervisedAgentRequest } from "@/lib/ai/schemas/supervised-agent-request";
import type { VerifiedSession } from "@/lib/auth/guards";
import { stableHash } from "@/lib/swagger/hash";
import { executeControlRun } from "@/lib/testing/control-run";
import type { TestingProjectManifest } from "@/lib/testing/project-manifest";
import { readSupervisedAgentConfig } from "./agent-config";
import { createAgentToolExecutor } from "./agent-executor";
import type { SupervisedAgentLoopResult } from "./agent-loop";
import { buildAgentPolicy } from "./agent-policy-builder";
import { runSupervisedAgent } from "./agent-service";
import {
  loadTeamProjectManifest,
  loadTeamRun,
  loadTeamRuns,
  recordTestRun,
} from "./evidence-store";

/**
 * Everything an authenticated agent request needs, assembled server-side.
 *
 * The request names a backend and an objective. Scope, evidence, and execution
 * all come from what this team already has: the stored project defines what the
 * agent may look at, the stored runs define what it may cite, and execution
 * reuses the same control-run path a pipeline uses.
 *
 * Approval metadata is stamped here rather than accepted from the caller. The
 * confirmation id proves *which* action was approved; who approved it and when
 * are facts about the session, not claims in a request body.
 */

/** How long a granted confirmation stays usable. */
const APPROVAL_TTL_MS = 5 * 60_000;

function gateway() {
  const configuration = readOpenRouterConfiguration();
  if (!configuration.configured) {
    throw new AiGatewayError({
      code: "configuration_error",
      message: "AI is not configured.",
    });
  }
  return new OpenRouterClient(configuration.config);
}

/**
 * Execution is available only when this server has a target configured for the
 * project's backend reference. Absent one, the agent's run tool fails closed
 * with a reason instead of inventing a destination.
 */
function runExecutor(teamId: string) {
  return async (input: {
    manifest: TestingProjectManifest;
    testCaseIds: readonly string[];
    maxRequests: number;
    signal: AbortSignal;
  }) => {
    const selected = new Set(input.testCaseIds);
    const scoped = {
      ...input.manifest,
      testCases: input.manifest.testCases.map((testCase) => ({
        ...testCase,
        enabled: selected.has(testCase.id),
      })),
    };
    const result = await executeControlRun(
      { manifest: scoped, stopOnFailure: false, timeoutMs: 30_000 },
      process.env,
      { signal: input.signal }
    );
    if (!result.ok) {
      throw new AiGatewayError({
        code: result.status === 400 ? "policy_blocked" : "configuration_error",
        message: result.error,
      });
    }
    // Recorded immediately so the agent's next tool call reads the run through
    // the same team-scoped loader as everything else.
    await recordTestRun({ teamId, run: result.run });
    return result.run;
  };
}

export async function runSupervisedAgentRequest(
  request: SupervisedAgentRequest,
  context: { session: VerifiedSession; signal: AbortSignal }
): Promise<SupervisedAgentLoopResult> {
  const { session } = context;
  const manifest = await loadTeamProjectManifest({
    teamId: session.teamId,
    backendId: request.backendId,
  });
  if (!manifest) {
    throw new AiGatewayError({
      code: "policy_blocked",
      message:
        "This backend has no stored testing project. Open its Quality tab once so the agent has something to work from.",
    });
  }

  const runs = await loadTeamRuns({
    teamId: session.teamId,
    backendId: request.backendId,
    limit: 20,
  });

  const now = new Date();
  const approvalScope = `agent-scope-${stableHash(`${session.teamId}:${session.userId}`)}`;
  const policy = buildAgentPolicy({
    manifest,
    runs,
    approvalScope,
    maxRequests: request.limits.maxTestRequests,
    now,
    approvals: request.approvals.map((approval) => ({
      confirmationId: approval.confirmationId,
      approvedBy: session.userId,
      approvedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + APPROVAL_TTL_MS).toISOString(),
    })),
  });

  const executor = createAgentToolExecutor({
    manifest,
    loadRun: async (runId) => {
      const loaded = await loadTeamRun({
        teamId: session.teamId,
        backendId: request.backendId,
        runId,
      });
      return loaded?.run ?? null;
    },
    runTests: runExecutor(session.teamId),
  });

  return runSupervisedAgent(
    request,
    gateway(),
    executor,
    readSupervisedAgentConfig(),
    {
      signal: context.signal,
      teamId: session.teamId,
      userId: `ai-user-${stableHash(`${session.teamId}:${session.userId}`)}`,
      policy,
    }
  );
}
