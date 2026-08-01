import { compareCodeUnits } from "./deterministic-order";
import type { ApiTestRun } from "./types";

/**
 * When to actually tell someone.
 *
 * The failure mode of alerting is not silence, it is volume. A monitor that
 * fires on every run of a broken endpoint trains people to ignore it, and then
 * it is not there for the outage that matters. So the interesting decisions
 * here are all about *not* sending: dedupe while a problem is unchanged,
 * require confirmation before paging, and always announce recovery.
 */

export type AlertSeverity = "info" | "warning" | "critical";

export type AlertRule = {
  id: string;
  name: string;
  enabled: boolean;
  /** Consecutive failing runs before the first alert. 1 pages immediately. */
  consecutiveFailures: number;
  severity: AlertSeverity;
  /** Silence repeats of an unchanged problem for this long. */
  repeatAfterMinutes: number;
  /** Announce when a previously failing schedule goes green. */
  notifyOnRecovery: boolean;
};

export const DEFAULT_ALERT_RULE: Omit<AlertRule, "id" | "name"> = {
  enabled: true,
  // Two, not one: a single failure is as likely to be a network blip as an
  // outage, and paging on blips is how a monitor loses its audience.
  consecutiveFailures: 2,
  severity: "warning",
  repeatAfterMinutes: 60,
  notifyOnRecovery: true,
};

export type AlertState = {
  /** Runs in a row that failed, including this one. */
  consecutiveFailures: number;
  /** When an alert was last sent for this schedule, ISO 8601. */
  lastAlertedAt?: string;
  /** The signature that was alerted on, so a *different* failure re-alerts. */
  lastSignature?: string;
};

export type AlertDecision = {
  send: boolean;
  severity: AlertSeverity;
  /** Why, so a silent monitor can be told from a broken one. */
  reason: string;
  kind: "failure" | "recovery" | "none";
  signature: string;
  nextState: AlertState;
};

/**
 * What is failing, not merely that something is.
 *
 * Two runs failing the same three cases are the same incident; a fourth case
 * joining is new information. Keying dedupe on the set of failing cases is what
 * separates "still broken" from "worse than before".
 */
export function failureSignature(run: ApiTestRun): string {
  const failing = run.results
    .filter((result) => result.status === "failed" || result.status === "error")
    .map((result) => result.testCaseId)
    .sort(compareCodeUnits);
  return failing.length === 0 ? "green" : failing.join(",");
}

export function decideAlert(input: {
  run: ApiTestRun;
  rule: AlertRule;
  state: AlertState;
  now: Date;
}): AlertDecision {
  const { rule, state, now } = input;
  const signature = failureSignature(input.run);
  const failing = signature !== "green";

  if (!rule.enabled) {
    return {
      send: false,
      severity: rule.severity,
      reason: "The alert rule is disabled.",
      kind: "none",
      signature,
      nextState: state,
    };
  }

  if (!failing) {
    const wasFailing = state.consecutiveFailures > 0;
    const nextState: AlertState = { consecutiveFailures: 0 };
    if (wasFailing && rule.notifyOnRecovery) {
      // Recovery is always worth sending: an unclosed incident is the other way
      // a monitor loses trust.
      return {
        send: true,
        severity: "info",
        reason: `Recovered after ${state.consecutiveFailures} failing run(s).`,
        kind: "recovery",
        signature,
        nextState,
      };
    }
    return {
      send: false,
      severity: rule.severity,
      reason: wasFailing ? "Recovered, but recovery alerts are off." : "The run passed.",
      kind: "none",
      signature,
      nextState,
    };
  }

  const consecutiveFailures = state.consecutiveFailures + 1;
  const nextFailing: AlertState = {
    consecutiveFailures,
    ...(state.lastAlertedAt ? { lastAlertedAt: state.lastAlertedAt } : {}),
    ...(state.lastSignature ? { lastSignature: state.lastSignature } : {}),
  };

  if (consecutiveFailures < rule.consecutiveFailures) {
    return {
      send: false,
      severity: rule.severity,
      reason: `${consecutiveFailures} of ${rule.consecutiveFailures} failing runs needed before alerting.`,
      kind: "none",
      signature,
      nextState: nextFailing,
    };
  }

  const alerted: AlertState = {
    consecutiveFailures,
    lastAlertedAt: now.toISOString(),
    lastSignature: signature,
  };

  // A changed set of failing cases is new information and bypasses the repeat
  // window; the same set inside the window is the incident already reported.
  if (state.lastSignature && state.lastSignature !== signature) {
    return {
      send: true,
      severity: rule.severity,
      reason: "The set of failing cases changed.",
      kind: "failure",
      signature,
      nextState: alerted,
    };
  }

  if (state.lastAlertedAt) {
    const elapsedMinutes = (now.getTime() - Date.parse(state.lastAlertedAt)) / 60_000;
    if (elapsedMinutes < rule.repeatAfterMinutes) {
      return {
        send: false,
        severity: rule.severity,
        reason: `Already alerted ${Math.round(elapsedMinutes)} minute(s) ago; repeating after ${rule.repeatAfterMinutes}.`,
        kind: "none",
        signature,
        nextState: nextFailing,
      };
    }
    return {
      send: true,
      severity: rule.severity,
      reason: `Still failing after ${rule.repeatAfterMinutes} minute(s).`,
      kind: "failure",
      signature,
      nextState: alerted,
    };
  }

  return {
    send: true,
    severity: rule.severity,
    reason: `${consecutiveFailures} consecutive failing run(s).`,
    kind: "failure",
    signature,
    nextState: alerted,
  };
}

export function buildAlertText(input: {
  scheduleName: string;
  run: ApiTestRun;
  decision: AlertDecision;
}): string {
  const { run, decision } = input;
  const heading =
    decision.kind === "recovery"
      ? `RECOVERED · ${input.scheduleName}`
      : `${decision.severity.toUpperCase()} · ${input.scheduleName}`;
  return [
    heading,
    `${run.passed}/${run.total} passed · ${run.failed} failed · ${run.errors} errored`,
    decision.reason,
  ].join("\n");
}
