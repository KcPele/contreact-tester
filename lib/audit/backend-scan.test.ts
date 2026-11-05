import { describe, expect, it } from "vitest";
import { runBackendScan } from "./backend-scan";
import { gradeFor, scoreFindings } from "./scoring";
import type { ProbeRequest, ProbeResponse, Prober } from "./types";

function respond(partial: Partial<ProbeResponse>): ProbeResponse {
  return { status: 200, headers: {}, body: "", durationMs: 1, ...partial };
}

/** A deliberately weak API used to prove each check fires. */
function vulnerableApi(log: ProbeRequest[] = []): Prober {
  return async (request) => {
    log.push(request);
    const origin = request.headers?.origin;
    const cors: Record<string, string> = origin ? { "access-control-allow-origin": origin, "access-control-allow-credentials": "true" } : {};
    if (request.method === "OPTIONS") {
      return respond({ status: 204, headers: { allow: "GET, POST, TRACE", ...cors } });
    }
    const url = new URL(request.url);
    const q = url.searchParams.get("q") ?? "";
    if (q.includes("'")) return respond({ status: 500, body: "ERROR: syntax error at or near \"'\"" });
    if (q.includes("<ctaudit7x>")) {
      return respond({ headers: { "content-type": "text/html" }, body: `<p>${q}</p>` });
    }
    return respond({
      headers: {
        "content-type": "application/json",
        server: "nginx/1.18.0",
        "x-powered-by": "Express",
        "set-cookie": "sessionid=abc; Path=/",
        ...cors,
      },
      body: JSON.stringify({ id: 1, email: "a@b.c", password_hash: "$2b$10$abcdefghijklmnopqrstuuabcdefghijklmnopqrstuvwxyzABCDE" }),
    });
  };
}

function hardenedApi(): Prober {
  return async (request) => {
    const authorized = Boolean(request.headers?.authorization?.startsWith("Bearer good"));
    if (request.method === "OPTIONS") return respond({ status: 204, headers: { allow: "GET" } });
    if (!authorized) return respond({ status: 401, headers: { "content-type": "application/json" }, body: "{}" });
    return respond({
      headers: {
        "content-type": "application/json",
        "strict-transport-security": "max-age=31536000",
        "x-content-type-options": "nosniff",
        "cache-control": "no-store",
        "ratelimit-limit": "100",
      },
      body: JSON.stringify({ id: 1, name: "ok" }),
    });
  };
}

describe("runBackendScan", () => {
  it("finds the weaknesses of a vulnerable API", async () => {
    const report = await runBackendScan({
      name: "vuln",
      subject: "https://api.example.com",
      targets: [{ method: "GET", url: "https://api.example.com/users?q=1", headers: { authorization: "Bearer x" } }],
      checkIds: ["auth-bypass", "cors", "injection", "security-headers", "info-disclosure", "cookie-flags", "sensitive-data", "http-methods"],
      prober: vulnerableApi(),
    });
    const checks = new Set(report.findings.map((finding) => finding.checkId));
    for (const id of ["auth-bypass", "cors", "injection", "security-headers", "info-disclosure", "cookie-flags", "sensitive-data", "http-methods"]) {
      expect(checks, id).toContain(id);
    }
    expect(report.counts.critical).toBeGreaterThan(0);
    expect(report.grade).toMatch(/[DF]/);
    expect(report.requestsSent).toBeGreaterThan(1);
  });

  it("gives a hardened API a clean grade", async () => {
    const report = await runBackendScan({
      name: "safe",
      subject: "https://api.example.com",
      targets: [{ method: "GET", url: "https://api.example.com/me", headers: { authorization: "Bearer good" } }],
      prober: hardenedApi(),
    });
    expect(report.findings).toEqual([]);
    expect(report.grade).toBe("A");
    expect(report.score).toBe(100);
  });

  it("never replays mutating methods", async () => {
    const log: ProbeRequest[] = [];
    await runBackendScan({
      name: "mutations",
      subject: "https://api.example.com",
      targets: [{ method: "DELETE", url: "https://api.example.com/users/1", headers: { authorization: "Bearer x" } }],
      prober: vulnerableApi(log),
    });
    expect(log.length).toBeGreaterThan(0);
    expect(log.some((request) => ["POST", "PUT", "PATCH", "DELETE"].includes(request.method))).toBe(false);
  });

  it("respects the request budget", async () => {
    const log: ProbeRequest[] = [];
    const report = await runBackendScan({
      name: "budget",
      subject: "s",
      targets: Array.from({ length: 10 }, (_, index) => ({ method: "GET", url: `https://api.example.com/${index}?q=1` })),
      prober: vulnerableApi(log),
      maxRequests: 5,
    });
    expect(log.length).toBe(5);
    expect(report.requestsSent).toBe(5);
  });

  it("reports unreachable targets as skipped, not passed", async () => {
    const report = await runBackendScan({
      name: "down",
      subject: "s",
      targets: [{ method: "GET", url: "https://down.example.com/" }],
      prober: async () => respond({ status: 0, error: "Network error" }),
    });
    expect(report.checks.every((check) => check.status === "skipped")).toBe(true);
    expect(report.facts.unreachable).toBe("1 of 1 target(s)");
  });

  it("produces stable finding ids across scans", async () => {
    const input = {
      name: "a",
      subject: "s",
      targets: [{ method: "GET", url: "https://api.example.com/users?q=1" }],
      prober: vulnerableApi(),
    };
    const first = await runBackendScan(input);
    const second = await runBackendScan(input);
    expect(first.findings.map((finding) => finding.id)).toEqual(second.findings.map((finding) => finding.id));
  });
});

describe("scoring", () => {
  it("discounts repeats of the same check", () => {
    const one = scoreFindings([{ id: "1", checkId: "h", severity: "low", confidence: "confirmed", title: "", target: "a", detail: "", remediation: "" }]);
    const many = scoreFindings(
      Array.from({ length: 30 }, (_, index) => ({ id: String(index), checkId: "h", severity: "low" as const, confidence: "confirmed" as const, title: "", target: String(index), detail: "", remediation: "" }))
    );
    expect(one).toBe(98);
    expect(many).toBeGreaterThan(80);
  });

  it("caps the grade when any critical exists", () => {
    expect(gradeFor(95, { critical: 1, high: 0, medium: 0, low: 0, info: 0 })).toBe("D");
  });
});
