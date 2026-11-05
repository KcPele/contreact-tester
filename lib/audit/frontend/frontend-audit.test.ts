import { describe, expect, it } from "vitest";
import type { ProbeResponse, Prober } from "../types";
import { runFrontendAudit } from "./frontend-audit";

const ok = (partial: Partial<ProbeResponse>): ProbeResponse => ({ status: 200, headers: {}, body: "", durationMs: 1, ...partial });
const notFound = ok({ status: 404 });

function site(routes: Record<string, ProbeResponse>): Prober {
  return async (request) => routes[new URL(request.url).pathname] ?? notFound;
}

describe("runFrontendAudit", () => {
  it("detects Next.js and its common leaks", async () => {
    const report = await runFrontendAudit({
      url: "https://app.example.com/",
      prober: site({
        "/": ok({
          headers: { "content-type": "text/html", "x-powered-by": "Next.js" },
          body: `<html><script src="/_next/static/chunks/main.js"></script><script src="https://cdn.other.com/x.js"></script><a href="/x" target="_blank">x</a></html>`,
        }),
        "/_next/static/chunks/main.js": ok({ body: 'const k="sk_live_abcdefghijklmnopqrstuvwx";NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY' }),
        "/_next/static/chunks/main.js.map": ok({ body: '{"version":3,"sources":[]}' }),
        "/.env": ok({ body: "DATABASE_URL=postgres://u:p@h/db" }),
      }),
    });
    expect(report.facts.framework).toBe("Next.js");
    const titles = report.findings.map((finding) => finding.title);
    expect(titles).toContain("Stripe live secret key shipped to the browser");
    expect(titles).toContain("Production source maps are public");
    expect(titles).toContain(".env file is publicly readable");
    expect(titles).toContain("No Content-Security-Policy");
    expect(titles.some((title) => title.includes("without SRI"))).toBe(true);
    expect(report.grade).toBe("F");
  });

  it("detects TanStack Start", async () => {
    const report = await runFrontendAudit({
      url: "https://t.example.com/",
      prober: site({ "/": ok({ headers: { "content-type": "text/html" }, body: "<script>window.$_TSR={}</script>" }) }),
    });
    expect(report.facts.framework).toBe("TanStack Start");
  });

  it("skips checks when the page is unreachable", async () => {
    const report = await runFrontendAudit({ url: "https://down.example.com/", prober: async () => ok({ status: 0, error: "Network error" }) });
    expect(report.facts.unreachable).toBe("Network error");
    expect(report.findings).toEqual([]);
  });
});
