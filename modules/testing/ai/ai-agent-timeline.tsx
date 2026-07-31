"use client";

import { Badge } from "@/components/ui/badge";
import type {
  AgentStopReason,
  SupervisedAgentActivity,
} from "@/lib/testing/ai/agent-loop";

/**
 * What the agent actually did, in order.
 *
 * An agent that reports only its conclusion is unreviewable — the conclusion is
 * the least verifiable part. The timeline shows each model turn and each tool
 * call so a reader can see which evidence the summary was built from, and
 * notice when it was built from none.
 *
 * Tool arguments are shown; tool *results* are not. They are bounded evidence
 * already summarised in the panels above, and dumping them here would bury the
 * sequence in payloads.
 */

const STOP_LABELS: Record<AgentStopReason, string> = {
  completed: "Completed",
  approval_required: "Waiting for approval",
  policy_blocked: "Blocked by policy",
  budget_exhausted: "Budget exhausted",
  tool_limit: "Tool turn limit reached",
  model_request_limit: "Model request limit reached",
  repeated_tool_call: "Stopped repeating itself",
  cancelled: "Cancelled",
  timed_out: "Timed out",
  invalid_model_output: "Model output was rejected",
  gateway_error: "Provider error",
};

const STOP_STYLES: Partial<Record<AgentStopReason, string>> = {
  completed: "border-success/40 bg-success/10 text-success",
  approval_required: "bg-muted text-muted-foreground",
  policy_blocked: "bg-destructive/10 text-destructive",
  gateway_error: "bg-destructive/10 text-destructive",
  invalid_model_output: "bg-destructive/10 text-destructive",
};

export function AgentStopBadge({ reason }: { reason: AgentStopReason }) {
  return (
    <Badge className={STOP_STYLES[reason] ?? "bg-muted text-muted-foreground"}>
      {STOP_LABELS[reason]}
    </Badge>
  );
}

function summarizeArguments(value: unknown): string {
  if (value === undefined || value === null) return "";
  try {
    const text = JSON.stringify(value);
    return text.length > 160 ? `${text.slice(0, 160)}…` : text;
  } catch {
    return "";
  }
}

export function AgentTimeline({
  activity,
}: {
  activity: readonly SupervisedAgentActivity[];
}) {
  if (activity.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-xs font-medium text-muted-foreground">Activity</h4>
      <ol className="flex flex-col gap-1">
        {activity.map((entry) => (
          <li
            key={`${entry.sequence}-${entry.kind}`}
            className="flex flex-wrap items-baseline gap-2 rounded-lg border px-3 py-2 text-xs"
          >
            <span className="font-mono text-muted-foreground tabular-nums">
              {String(entry.sequence).padStart(2, "0")}
            </span>
            <Badge variant="outline">{entry.kind.replace("_", " ")}</Badge>
            {entry.toolName ? (
              <span className="font-mono font-medium">{entry.toolName}</span>
            ) : null}
            {entry.code ? <span className="text-muted-foreground">{entry.code}</span> : null}
            {entry.arguments !== undefined ? (
              <span className="min-w-0 truncate font-mono text-muted-foreground">
                {summarizeArguments(entry.arguments)}
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
