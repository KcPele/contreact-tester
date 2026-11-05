import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { assertScannableUrl, createNodeProber, privateTargetsAllowed } = await import("./node-prober");
const { runBackendScan } = await import("../backend-scan");
const { runFrontendAudit } = await import("../frontend/frontend-audit");

let server: Server;
let base = "";

beforeAll(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://x");
    const origin = request.headers.origin;
    if (origin) {
      response.setHeader("access-control-allow-origin", origin);
      response.setHeader("access-control-allow-credentials", "true");
    }
    if (request.method === "OPTIONS") {
      response.setHeader("allow", "GET, TRACE");
      response.writeHead(204).end();
      return;
    }
    if (url.pathname === "/.env") {
      response.writeHead(200, { "content-type": "text/plain" }).end("SECRET_KEY=abc");
      return;
    }
    if (url.pathname === "/") {
      response.writeHead(200, { "content-type": "text/html", "x-powered-by": "Next.js" }).end('<html><script src="/_next/static/a.js"></script></html>');
      return;
    }
    response.setHeader("set-cookie", ["sid=1; Path=/", "theme=dark"]);
    response.writeHead(200, { "content-type": "application/json", server: "toy/1.0.2" });
    response.end(JSON.stringify({ q: url.searchParams.get("q") }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe("node prober", () => {
  it("blocks private targets when private scanning is off", () => {
    expect(() => assertScannableUrl("http://127.0.0.1/", false)).toThrow();
    expect(() => assertScannableUrl("ftp://example.com/", true)).toThrow();
    expect(privateTargetsAllowed({ NODE_ENV: "production" })).toBe(false);
    expect(privateTargetsAllowed({ NODE_ENV: "production", AUDIT_ALLOW_PRIVATE_TARGETS: "true" })).toBe(true);
  });

  it("returns an error response instead of throwing for blocked targets", async () => {
    const probe = createNodeProber({ allowPrivate: false });
    const response = await probe({ method: "GET", url: `${base}/x` });
    expect(response.status).toBe(0);
    expect(response.error).toBeDefined();
  });

  it("scans a real HTTP server end to end", async () => {
    const report = await runBackendScan({
      name: "toy",
      subject: base,
      targets: [{ method: "GET", url: `${base}/items?q=1` }],
      prober: createNodeProber({ allowPrivate: true }),
    });
    const checks = new Set(report.findings.map((finding) => finding.checkId));
    expect(checks).toContain("cors");
    expect(checks).toContain("cookie-flags");
    expect(checks).toContain("http-methods");
    expect(checks).toContain("info-disclosure");
    expect(report.findings.filter((finding) => finding.checkId === "cookie-flags")).toHaveLength(2);
  });

  it("audits a real frontend end to end", async () => {
    const report = await runFrontendAudit({ url: `${base}/`, prober: createNodeProber({ allowPrivate: true }) });
    expect(report.facts.framework).toBe("Next.js");
    expect(report.findings.map((finding) => finding.title)).toContain(".env file is publicly readable");
  });
});
