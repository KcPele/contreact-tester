import type { ApiTestRun } from "./types";
import type { ApiTestRunComparison } from "./run-comparison";

/**
 * Chat notifications for a run.
 *
 * Deliberately quiet: a bot that posts on every green run gets muted, and then
 * it is not there for the run that matters. `shouldNotify` is the whole point of
 * this module — the formatting is incidental.
 */

export type NotificationTrigger = "always" | "on-failure" | "on-change";

export type NotificationDecision = {
  notify: boolean;
  /** Why, so a user can tell a silent integration from a broken one. */
  reason: string;
};

export function shouldNotify(
  run: ApiTestRun,
  comparison: ApiTestRunComparison | undefined,
  trigger: NotificationTrigger
): NotificationDecision {
  const failing = run.failed + run.errors > 0;

  if (trigger === "always") return { notify: true, reason: "Configured to post every run" };

  if (trigger === "on-failure") {
    return failing
      ? { notify: true, reason: "The run has failures" }
      : { notify: false, reason: "The run passed" };
  }

  const regressions = comparison?.cases.filter(
    (entry) => entry.classification === "new-regression"
  ).length ?? 0;
  const fixes = comparison?.cases.filter(
    (entry) => entry.classification === "fix"
  ).length ?? 0;

  if (!comparison) {
    // With nothing to compare against, a failing run is still worth saying.
    return failing
      ? { notify: true, reason: "First run, and it has failures" }
      : { notify: false, reason: "Nothing to compare against yet" };
  }
  if (regressions > 0) return { notify: true, reason: `${regressions} new regression(s)` };
  if (fixes > 0) return { notify: true, reason: `${fixes} case(s) recovered` };
  return { notify: false, reason: "Nothing changed since the previous run" };
}

/**
 * A plain-text payload both Slack and Teams accept, so one webhook field works
 * for either without asking a user which product they use.
 */
export function buildNotificationText(
  run: ApiTestRun,
  comparison: ApiTestRunComparison | undefined,
  reason: string
): string {
  const verdict = run.failed + run.errors > 0 ? "FAILED" : "passed";
  const lines = [
    `${run.name} ${verdict} — ${run.passed}/${run.total} passed`,
    `Reason: ${reason}`,
  ];

  const regressions = comparison?.cases.filter(
    (entry) => entry.classification === "new-regression"
  ) ?? [];
  if (regressions.length > 0) {
    lines.push(
      `New regressions: ${regressions
        .slice(0, 5)
        .map((entry) => entry.testCaseName ?? entry.testCaseId)
        .join(", ")}${regressions.length > 5 ? `, +${regressions.length - 5} more` : ""}`
    );
  }

  return lines.join("\n");
}

export type NotificationResult =
  | { ok: true; skipped?: false }
  | { ok: true; skipped: true; reason: string }
  | { ok: false; error: string };

/**
 * Posts to a webhook. Failure to notify never fails the run — a chat outage is
 * not a test result, and conflating the two would make the gate lie.
 */
export async function postNotification(input: {
  webhookUrl: string;
  text: string;
  fetchImplementation?: typeof fetch;
}): Promise<NotificationResult> {
  let parsed: URL;
  try {
    parsed = new URL(input.webhookUrl);
  } catch {
    return { ok: false, error: "The webhook URL is not a valid URL" };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, error: "A webhook URL must use https" };
  }

  try {
    const send = input.fetchImplementation ?? fetch;
    const response = await send(input.webhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: input.text }),
    });
    return response.ok
      ? { ok: true }
      : { ok: false, error: `The webhook responded ${response.status}` };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "The webhook call failed" };
  }
}
