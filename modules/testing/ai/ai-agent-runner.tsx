"use client";

import { Bot, ShieldAlert, Square } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import type { TestingProjectManifest } from "@/lib/testing/project-manifest";
import { AgentStopBadge, AgentTimeline } from "./ai-agent-timeline";
import { AiFailureAlert } from "./ai-failure-alert";
import { AGENT_LIMITS, useAiAgentRun } from "./use-ai-agent-run";

/**
 * A bounded agent run with a human in the loop.
 *
 * Three properties are load-bearing and visible in the UI rather than only in
 * the code: the agent cannot decide pass or fail, every state-changing action
 * stops for explicit approval, and the whole run is capped in turns, tokens,
 * spend, and wall-clock time.
 *
 * The summary is shown last, after the activity that produced it, because the
 * summary is the least verifiable part of the output.
 */
export function AiAgentRunner({
  backendId,
  buildManifest,
}: {
  backendId: string;
  buildManifest: () => Promise<TestingProjectManifest>;
}) {
  const agent = useAiAgentRun(backendId, buildManifest);

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bot className="size-4" /> Supervised agent
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Give it an objective. It can read this backend&apos;s endpoints, tests, suites, and past
          runs, and propose drafts. It cannot decide pass or fail, and anything state-changing
          stops for your approval.
        </p>

        <Textarea
          value={agent.objective}
          onChange={(event) => agent.setObjective(event.target.value)}
          placeholder="e.g. Find endpoints with no negative-path coverage and propose cases for the two most important."
          rows={3}
          aria-label="Agent objective"
        />

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            disabled={agent.isPending || agent.objective.trim().length === 0}
            onClick={agent.start}
          >
            {agent.isPending ? <Spinner data-icon="inline-start" /> : null}
            Run agent
          </Button>
          {agent.isPending ? (
            <Button type="button" variant="outline" onClick={agent.cancel}>
              <Square data-icon="inline-start" /> Cancel
            </Button>
          ) : null}
          <span className="text-xs text-muted-foreground">
            ≤{AGENT_LIMITS.maxModelRequests} model calls · ≤{AGENT_LIMITS.maxTestRequests} test
            requests · ≤${AGENT_LIMITS.maxCostUsd} · ≤{AGENT_LIMITS.maxElapsedMs / 1_000}s
          </span>
        </div>

        <AiFailureAlert title="Agent run failed" error={agent.error} />

        {agent.awaitingApproval && agent.result?.confirmation ? (
          <Alert>
            <ShieldAlert />
            <AlertTitle>Approval required</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-2">
              <span>{agent.result.confirmation.reason}</span>
              <Button type="button" size="sm" onClick={agent.approveAndResume}>
                Approve and continue
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}

        {agent.result ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <AgentStopBadge reason={agent.result.stopReason} />
              <span className="text-xs text-muted-foreground">
                {agent.result.usage.modelRequests} model call(s) ·{" "}
                {agent.result.usage.toolTurns} tool turn(s) ·{" "}
                {agent.result.usage.testRequests} test request(s) · $
                {agent.result.usage.costUsd.toFixed(4)} · {agent.result.usage.elapsedMs}ms
              </span>
            </div>

            {agent.result.deterministicRuns.length > 0 ? (
              <section className="flex flex-col gap-2">
                <h4 className="text-xs font-medium text-muted-foreground">
                  Deterministic runs it triggered
                </h4>
                <ul className="flex flex-col gap-1">
                  {agent.result.deterministicRuns.map((run) => (
                    <li
                      key={run.runId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                    >
                      <span className="font-mono">{run.runId}</span>
                      <span className="text-muted-foreground">
                        {run.passed}/{run.total} passed · {run.failed} failed · {run.errors}{" "}
                        errored
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <AgentTimeline activity={agent.result.activity} />

            {agent.result.final ? (
              <section className="flex flex-col gap-2 rounded-lg border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-medium">Summary</h4>
                  <Badge variant="secondary">review required</Badge>
                </div>
                <p className="text-sm">{agent.result.final.summary}</p>
                {agent.result.final.observations.length > 0 ? (
                  <ul className="flex list-disc flex-col gap-1 pl-4 text-xs text-muted-foreground">
                    {agent.result.final.observations.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : null}
                {agent.result.final.recommendations.length > 0 ? (
                  <>
                    <h5 className="text-xs font-medium text-muted-foreground">Recommendations</h5>
                    <ul className="flex list-disc flex-col gap-1 pl-4 text-xs text-muted-foreground">
                      {agent.result.final.recommendations.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </section>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
