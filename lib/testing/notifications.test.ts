import { describe, expect, it, vi } from "vitest";
import { caseResult, testRun } from "./analytics-test-fixtures";
import {
  buildNotificationText,
  postNotification,
  shouldNotify,
} from "./notifications";
import type { ApiTestRunComparison } from "./run-comparison";

const passingRun = testRun("r-1", [caseResult("a", "passed")]);
const failingRun = testRun("r-2", [caseResult("a", "failed")]);

function comparison(classifications: string[]): ApiTestRunComparison {
  return {
    cases: classifications.map((classification, index) => ({
      classification,
      testCaseId: `t-${index}`,
      testCaseName: `case ${index}`,
    })),
  } as unknown as ApiTestRunComparison;
}

describe("shouldNotify", () => {
  it("posts every run when configured to", () => {
    expect(shouldNotify(passingRun, undefined, "always").notify).toBe(true);
  });

  it("stays quiet on a green run when configured for failures", () => {
    expect(shouldNotify(passingRun, undefined, "on-failure")).toMatchObject({
      notify: false,
      reason: "The run passed",
    });
    expect(shouldNotify(failingRun, undefined, "on-failure").notify).toBe(true);
  });

  it("on-change stays quiet when nothing changed", () => {
    const decision = shouldNotify(passingRun, comparison(["unchanged-pass"]), "on-change");

    expect(decision).toMatchObject({ notify: false });
    expect(decision.reason).toContain("Nothing changed");
  });

  it("on-change speaks up for a regression and for a recovery", () => {
    expect(shouldNotify(failingRun, comparison(["new-regression"]), "on-change")).toMatchObject({
      notify: true,
    });
    expect(shouldNotify(passingRun, comparison(["fix"]), "on-change")).toMatchObject({
      notify: true,
    });
  });

  it("still reports a first failing run with nothing to compare against", () => {
    expect(shouldNotify(failingRun, undefined, "on-change").notify).toBe(true);
    expect(shouldNotify(passingRun, undefined, "on-change").notify).toBe(false);
  });

  it("always gives a reason, so silence is distinguishable from breakage", () => {
    for (const trigger of ["always", "on-failure", "on-change"] as const) {
      expect(shouldNotify(passingRun, undefined, trigger).reason.length).toBeGreaterThan(0);
    }
  });
});

describe("buildNotificationText", () => {
  it("leads with the verdict and the counts", () => {
    const text = buildNotificationText(failingRun, undefined, "The run has failures");

    expect(text).toContain("FAILED");
    expect(text).toContain("0/1 passed");
    expect(text).toContain("The run has failures");
  });

  it("names regressions and truncates a long list", () => {
    const many = comparison(Array.from({ length: 8 }, () => "new-regression"));

    const text = buildNotificationText(failingRun, many, "8 new regression(s)");

    expect(text).toContain("case 0");
    expect(text).toContain("+3 more");
  });

  it("omits the regression line when there are none", () => {
    const text = buildNotificationText(passingRun, comparison(["unchanged-pass"]), "x");

    expect(text).not.toContain("New regressions");
  });
});

describe("postNotification", () => {
  it("refuses a non-https webhook rather than leaking over plaintext", async () => {
    const result = await postNotification({
      webhookUrl: "http://hooks.example.com/x",
      text: "hi",
    });

    expect(result).toEqual({ ok: false, error: "A webhook URL must use https" });
  });

  it("refuses a malformed URL", async () => {
    expect(await postNotification({ webhookUrl: "not a url", text: "hi" })).toMatchObject({
      ok: false,
    });
  });

  it("posts a JSON text payload both Slack and Teams accept", async () => {
    const send = vi.fn(async () => new Response("ok", { status: 200 }));

    const result = await postNotification({
      webhookUrl: "https://hooks.example.com/x",
      text: "hello",
      fetchImplementation: send as unknown as typeof fetch,
    });

    expect(result.ok).toBe(true);
    const [, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ text: "hello" });
  });

  it("reports a non-2xx without throwing", async () => {
    const send = vi.fn(async () => new Response("no", { status: 500 }));

    expect(await postNotification({
      webhookUrl: "https://hooks.example.com/x",
      text: "hello",
      fetchImplementation: send as unknown as typeof fetch,
    })).toMatchObject({ ok: false, error: "The webhook responded 500" });
  });

  it("reports a transport failure without throwing, so a chat outage cannot fail a run", async () => {
    const send = vi.fn(async () => { throw new Error("network down"); });

    expect(await postNotification({
      webhookUrl: "https://hooks.example.com/x",
      text: "hello",
      fetchImplementation: send as unknown as typeof fetch,
    })).toMatchObject({ ok: false, error: "network down" });
  });
});
