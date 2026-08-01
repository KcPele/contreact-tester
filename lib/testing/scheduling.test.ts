import { describe, expect, it } from "vitest";
import { DEFAULT_ALERT_RULE, buildAlertText, decideAlert, failureSignature } from "./alerting";
import {
  assessSchedule,
  scheduleHealth,
  selectDueSchedules,
  summarizeMonitoring,
  type RunSchedule,
} from "./scheduling";
import { classifyTarget, decideRun } from "./environment-policy";
import type { ApiTestRun } from "./types";

const now = new Date("2026-08-01T12:00:00.000Z");

function schedule(overrides: Partial<RunSchedule> = {}): RunSchedule {
  return {
    id: "schedule-1",
    backendId: "backend-1",
    name: "smoke every 15m",
    enabled: true,
    intervalMinutes: 15,
    alertRule: { id: "rule-1", name: "default", ...DEFAULT_ALERT_RULE },
    consecutiveFailures: 0,
    createdBy: "a@example.test",
    createdAt: "2026-07-01T00:00:00.000Z",
    ...overrides,
  };
}

function run(failedCaseIds: string[]): ApiTestRun {
  const results = ["c-1", "c-2", "c-3"].map((id) => ({
    id: `result-${id}`,
    testCaseId: id,
    endpointId: "endpoint-1",
    testCaseName: id,
    status: failedCaseIds.includes(id) ? ("failed" as const) : ("passed" as const),
    startedAt: now.toISOString(),
    completedAt: now.toISOString(),
    durationMs: 5,
    assertionResults: [],
  }));
  return {
    id: "run-1",
    backendId: "backend-1",
    name: "scheduled",
    trigger: "scheduled",
    status: failedCaseIds.length > 0 ? "failed" : "passed",
    startedAt: now.toISOString(),
    completedAt: now.toISOString(),
    total: results.length,
    passed: results.length - failedCaseIds.length,
    failed: failedCaseIds.length,
    errors: 0,
    skipped: 0,
    results,
  };
}

describe("when a schedule is due", () => {
  it("runs immediately the first time", () => {
    expect(assessSchedule(schedule(), now)).toMatchObject({ due: true, reason: "Has never run." });
  });

  it("waits for the interval, then reports how late it is", () => {
    const early = assessSchedule(
      schedule({ lastRunAt: "2026-08-01T11:55:00.000Z" }),
      now
    );
    expect(early.due).toBe(false);
    expect(early.overdueByMinutes).toBe(-10);

    const late = assessSchedule(schedule({ lastRunAt: "2026-08-01T11:00:00.000Z" }), now);
    expect(late.due).toBe(true);
    expect(late.overdueByMinutes).toBe(45);
  });

  it("never fires a disabled schedule", () => {
    expect(assessSchedule(schedule({ enabled: false }), now).due).toBe(false);
  });

  it("drains the most overdue first, and caps the batch", () => {
    // A tick that fired everything after an outage would take longer than the
    // interval and never catch up.
    const schedules = [
      schedule({ id: "a", lastRunAt: "2026-08-01T11:50:00.000Z" }),
      schedule({ id: "b", lastRunAt: "2026-08-01T09:00:00.000Z" }),
      schedule({ id: "c", lastRunAt: "2026-08-01T10:00:00.000Z" }),
    ];
    const due = selectDueSchedules({ schedules, now, maxPerTick: 2 });
    expect(due.map((entry) => entry.schedule.id)).toEqual(["b", "c"]);
  });
});

describe("monitoring tells measured from unmeasured", () => {
  it("calls a schedule that stopped running stale, not passing", () => {
    const stale = scheduleHealth(
      schedule({ lastRunAt: "2026-08-01T09:00:00.000Z", lastStatus: "passed" }),
      now
    );
    expect(stale.status).toBe("stale");
  });

  it("excludes stale schedules from uptime rather than counting them green", () => {
    const summary = summarizeMonitoring(
      [
        schedule({ id: "a", name: "a", lastRunAt: "2026-08-01T11:55:00.000Z", lastStatus: "passed" }),
        schedule({ id: "b", name: "b", lastRunAt: "2026-08-01T11:55:00.000Z", lastStatus: "failed" }),
        schedule({ id: "c", name: "c", lastRunAt: "2026-07-01T00:00:00.000Z", lastStatus: "passed" }),
      ],
      now
    );
    expect(summary.stale).toBe(1);
    expect(summary.uptimeBasisPoints).toBe(5_000);
  });

  it("reports unknown uptime when nothing has run", () => {
    expect(summarizeMonitoring([schedule()], now).uptimeBasisPoints).toBeNull();
  });
});

describe("alerting is mostly about not sending", () => {
  const rule = { id: "rule-1", name: "default", ...DEFAULT_ALERT_RULE };

  it("waits for confirmation before the first alert", () => {
    const first = decideAlert({ run: run(["c-1"]), rule, state: { consecutiveFailures: 0 }, now });
    expect(first.send).toBe(false);
    expect(first.reason).toContain("1 of 2");

    const second = decideAlert({
      run: run(["c-1"]),
      rule,
      state: first.nextState,
      now,
    });
    expect(second.send).toBe(true);
    expect(second.kind).toBe("failure");
  });

  it("stays quiet while the same problem persists", () => {
    const alerted = { consecutiveFailures: 2, lastAlertedAt: now.toISOString(), lastSignature: "c-1" };
    const repeat = decideAlert({
      run: run(["c-1"]),
      rule,
      state: alerted,
      now: new Date("2026-08-01T12:10:00.000Z"),
    });
    expect(repeat.send).toBe(false);
    expect(repeat.reason).toContain("Already alerted");
  });

  it("re-alerts once the repeat window passes", () => {
    const alerted = { consecutiveFailures: 2, lastAlertedAt: now.toISOString(), lastSignature: "c-1" };
    const later = decideAlert({
      run: run(["c-1"]),
      rule,
      state: alerted,
      now: new Date("2026-08-01T13:30:00.000Z"),
    });
    expect(later.send).toBe(true);
  });

  it("re-alerts immediately when a different case starts failing", () => {
    // Same incident is noise; a wider blast radius is news.
    const alerted = { consecutiveFailures: 2, lastAlertedAt: now.toISOString(), lastSignature: "c-1" };
    const worse = decideAlert({
      run: run(["c-1", "c-2"]),
      rule,
      state: alerted,
      now: new Date("2026-08-01T12:05:00.000Z"),
    });
    expect(worse.send).toBe(true);
    expect(worse.reason).toContain("set of failing cases changed");
  });

  it("always closes the incident", () => {
    const recovery = decideAlert({
      run: run([]),
      rule,
      state: { consecutiveFailures: 3, lastAlertedAt: now.toISOString(), lastSignature: "c-1" },
      now,
    });
    expect(recovery).toMatchObject({ send: true, kind: "recovery", severity: "info" });
    expect(recovery.nextState.consecutiveFailures).toBe(0);
    expect(buildAlertText({ scheduleName: "smoke", run: run([]), decision: recovery })).toContain(
      "RECOVERED"
    );
  });

  it("says nothing at all on a green run that was already green", () => {
    const quiet = decideAlert({ run: run([]), rule, state: { consecutiveFailures: 0 }, now });
    expect(quiet.send).toBe(false);
    expect(quiet.kind).toBe("none");
  });

  it("keys dedupe on which cases fail, not on how many", () => {
    expect(failureSignature(run(["c-2", "c-1"]))).toBe("c-1,c-2");
    expect(failureSignature(run([]))).toBe("green");
  });
});

describe("production is the default assumption", () => {
  it("recognises loopback and self-described non-production hosts", () => {
    expect(classifyTarget("http://localhost:3000").requiresApproval).toBe(false);
    expect(classifyTarget("https://api.staging.example.com").environment).toBe("staging");
    expect(classifyTarget("https://dev-api.example.com").environment).toBe("development");
  });

  it("treats an unclassifiable host as production", () => {
    // The asymmetry is the point: a host that says staging is believed, a host
    // that says nothing is not.
    const assessment = classifyTarget("https://api.example.com");
    expect(assessment.environment).toBe("unknown");
    expect(assessment.requiresApproval).toBe(true);
  });

  it("requires an approval naming that exact target", () => {
    const approval = {
      id: "a-1",
      backendId: "backend-1",
      baseUrl: "https://api.example.com",
      approvedBy: "admin@example.test",
      approvedAt: now.toISOString(),
      expiresAt: "2026-08-01T12:30:00.000Z",
      reason: "post-deploy smoke",
    };
    expect(
      decideRun({
        baseUrl: "https://api.example.com",
        approvals: [approval],
        backendId: "backend-1",
        now,
        canApprove: true,
      }).allowed
    ).toBe(true);

    // An approval for one host must never authorise another.
    expect(
      decideRun({
        baseUrl: "https://other.example.com",
        approvals: [approval],
        backendId: "backend-1",
        now,
        canApprove: true,
      }).allowed
    ).toBe(false);
  });

  it("expires an approval rather than letting it become permanent", () => {
    const expired = {
      id: "a-1",
      backendId: "backend-1",
      baseUrl: "https://api.example.com",
      approvedBy: "admin@example.test",
      approvedAt: "2026-08-01T10:00:00.000Z",
      expiresAt: "2026-08-01T10:30:00.000Z",
      reason: "earlier",
    };
    const decision = decideRun({
      baseUrl: "https://api.example.com",
      approvals: [expired],
      backendId: "backend-1",
      now,
      canApprove: false,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toContain("An admin must approve");
  });
});
