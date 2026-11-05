import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { ProbeResponse } from "@/lib/audit/types";
import { branchMatches } from "./branch-match";
import { executeAutomation, isDue, shouldNotifyAutomation, type ExecutionDependencies } from "./execute";
import { automationSecret, decidePush, githubActionsWorkflow, parsePush, verifyBearer, verifyGithubSignature } from "./github";
import type { Automation, AutomationConfig } from "./types";

const ok = (partial: Partial<ProbeResponse> = {}): ProbeResponse => ({ status: 200, headers: {}, body: "", durationMs: 30, ...partial });

function automation(config: AutomationConfig, state: Record<string, unknown> = {}): Automation {
  return {
    id: "a1", name: "test", enabled: true, config, state, consecutiveFailures: 0, createdBy: "u", createdAt: "",
    triggers: { schedule: { enabled: true, intervalMinutes: 60 }, github: { enabled: true, branches: ["main", "release/*"] } },
    notify: { on: "on-failure" },
  };
}

const deps = (response: ProbeResponse): ExecutionDependencies => ({
  prober: async () => response,
  certificateDaysLeft: async () => ({ daysLeft: 10, issuer: "R3", validTo: "2026-11-15" }),
});

describe("executeAutomation", () => {
  it("passes and fails uptime checks", async () => {
    const config = { type: "uptime", url: "https://x.dev/health", method: "GET", expectStatus: 200, maxLatencyMs: 100 } as const;
    expect((await executeAutomation(automation(config), deps(ok()))).status).toBe("passed");
    const slow = await executeAutomation(automation(config), deps(ok({ durationMs: 500 })));
    expect(slow.status).toBe("failed");
    expect(slow.summary).toContain("budget");
  });

  it("warns inside the TLS window", async () => {
    const result = await executeAutomation(automation({ type: "ssl-expiry", host: "x.dev", port: 443, warnDays: 21 }), deps(ok()));
    expect(result.status).toBe("failed");
    expect(result.metrics.daysLeft).toBe(10);
  });

  it("records a header baseline, then detects drift", async () => {
    const config: AutomationConfig = { type: "header-watch", url: "https://x.dev", headers: ["Content-Security-Policy"] };
    const first = await executeAutomation(automation(config), deps(ok({ headers: { "content-security-policy": "default-src 'self'" } })));
    expect(first.nextState).toEqual({ headers: { "content-security-policy": "default-src 'self'" } });
    const drift = await executeAutomation(automation(config, first.nextState), deps(ok({ headers: {} })));
    expect(drift.status).toBe("failed");
    expect(drift.nextState).toBeUndefined();
  });

  it("gates a security scan on severity", async () => {
    const result = await executeAutomation(
      automation({ type: "security-scan", subject: "s", targets: [{ method: "GET", url: "https://x.dev/a" }], checkIds: ["info-disclosure"], failOn: "low", minScore: 0 }),
      deps(ok({ headers: { server: "nginx/1.2.3" } }))
    );
    expect(result.status).toBe("failed");
    expect(result.report?.findings).toHaveLength(1);
  });

  it("errors when the scan target is unreachable", async () => {
    const result = await executeAutomation(
      automation({ type: "frontend-audit", url: "https://down.dev", failOn: "high", minScore: 0 }),
      deps(ok({ status: 0, error: "Network error" }))
    );
    expect(result.status).toBe("error");
  });
});

describe("scheduling and notification", () => {
  it("is due after the interval", () => {
    const base = automation({ type: "uptime", url: "https://x.dev", method: "GET", expectStatus: 200, maxLatencyMs: 100 });
    const now = new Date("2026-11-05T12:00:00Z");
    expect(isDue(base, now)).toBe(true);
    expect(isDue({ ...base, lastRunAt: "2026-11-05T11:30:00Z" }, now)).toBe(false);
    expect(isDue({ ...base, lastRunAt: "2026-11-05T10:59:00Z" }, now)).toBe(true);
  });
  it("notifies on change only when status flips", () => {
    expect(shouldNotifyAutomation("on-change", "passed", "passed")).toBe(false);
    expect(shouldNotifyAutomation("on-change", "passed", "failed")).toBe(true);
    expect(shouldNotifyAutomation("on-failure", undefined, "error")).toBe(true);
  });
});

describe("github triggers", () => {
  const secret = automationSecret("server-key", "a1", 1);

  it("verifies webhook signatures and bearer tokens", () => {
    const body = JSON.stringify({ ref: "refs/heads/main" });
    const signature = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
    expect(verifyGithubSignature(secret, body, signature)).toBe(true);
    expect(verifyGithubSignature(secret, `${body} `, signature)).toBe(false);
    expect(verifyGithubSignature(secret, body, null)).toBe(false);
    expect(verifyBearer(secret, `Bearer ${secret}`)).toBe(true);
    expect(verifyBearer(secret, "Bearer nope")).toBe(false);
    expect(automationSecret("server-key", "a1", 2)).not.toBe(secret);
  });

  it("parses webhook and Actions payloads", () => {
    expect(parsePush({ ref: "refs/heads/main", after: "abc", repository: { full_name: "o/r" }, pusher: { name: "kc" } }))
      .toEqual({ repository: "o/r", branch: "main", sha: "abc", pusher: "kc" });
    expect(parsePush({ ref: "refs/heads/dev", sha: "def", repository: "o/r", actor: "bot" })?.branch).toBe("dev");
    expect(parsePush({ ref: "refs/tags/v1", after: "abc", repository: "o/r" })).toBeNull();
  });

  it("filters by branch and repository", () => {
    const { triggers } = automation({ type: "uptime", url: "https://x.dev", method: "GET", expectStatus: 200, maxLatencyMs: 1 });
    expect(decidePush(triggers, true, { repository: "o/r", branch: "release/1.2", sha: "a" }).run).toBe(true);
    expect(decidePush(triggers, true, { repository: "o/r", branch: "feature/x", sha: "a" }).run).toBe(false);
    expect(decidePush({ ...triggers, github: { ...triggers.github, repository: "o/other" } }, true, { repository: "o/r", branch: "main", sha: "a" }).run).toBe(false);
    expect(branchMatches("feature/a/b", ["feature/**"])).toBe(true);
    expect(branchMatches("feature/a/b", ["feature/*"])).toBe(false);
  });

  it("generates a workflow that fails the job on a failed verdict", () => {
    const yaml = githubActionsWorkflow({ name: "API", endpoint: "https://ct.dev/api/automations/github/a1", branches: ["main"], secretName: "CT_AUTOMATION_SECRET" });
    expect(yaml).toContain('branches: ["main"]');
    expect(yaml).toContain("secrets.CT_AUTOMATION_SECRET");
    expect(yaml).toContain('"status":"passed"');
  });
});

describe("audit automations", () => {
  it("audits a fetched OpenAPI document", async () => {
    const spec = JSON.stringify({ openapi: "3.0.3", info: { title: "T" }, servers: [{ url: "http://t.dev" }], paths: { "/x": { post: { responses: { "200": { description: "ok" } } } } } });
    const result = await executeAutomation(
      automation({ type: "spec-audit", url: "https://t.dev/openapi.json", failOn: "high", minScore: 0 }),
      deps(ok({ body: spec }))
    );
    expect(result.status).toBe("failed");
    expect(result.report?.kind).toBe("spec");
  });

  it("errors clearly when dependency audits are unavailable or the file is missing", async () => {
    const config: AutomationConfig = { type: "dependency-audit", url: "https://raw.example/pnpm-lock.yaml", failOn: "high", minScore: 0 };
    expect((await executeAutomation(automation(config), deps(ok()))).summary).toContain("not available");
    const missing = await executeAutomation(automation(config), { ...deps(ok({ status: 404 })), auditDependencies: async () => { throw new Error("unreachable"); } });
    expect(missing.summary).toContain("HTTP 404");
  });
});
