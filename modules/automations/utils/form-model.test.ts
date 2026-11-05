import { describe, expect, it } from "vitest";
import { withoutConsent, type Automation } from "@/lib/automations/types";
import { buildAutomationInput, emptyForm, formFromAutomation } from "./form-model";

describe("automation form model", () => {
  it("requires authorisation", () => {
    const result = buildAutomationInput({ ...emptyForm("uptime"), name: "Health", url: "https://api.dev/health" });
    expect(result).toEqual({ ok: false, error: "Confirm you are authorised to test this target." });
  });

  it("builds an uptime automation with GitHub trigger", () => {
    const result = buildAutomationInput({
      ...emptyForm("uptime"), name: "Health", url: "https://api.dev/health", authorized: true,
      githubEnabled: true, repository: "acme/api", branches: "main, release/*",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.input.config).toMatchObject({ type: "uptime", url: "https://api.dev/health", expectStatus: 200 });
    expect(result.input.triggers.github).toEqual({ enabled: true, repository: "acme/api", branches: ["main", "release/*"] });
  });

  it("normalises an SSL host entered as a URL", () => {
    const result = buildAutomationInput({ ...emptyForm("ssl-expiry"), name: "TLS", host: "https://api.dev/x", authorized: true });
    expect(result.ok && result.input.config).toMatchObject({ host: "api.dev" });
  });

  it("rejects a security scan with no targets", () => {
    const result = buildAutomationInput({ ...emptyForm("security-scan"), name: "Scan", authorized: true });
    expect(result.ok).toBe(false);
  });

  it("round-trips through the edit form", () => {
    const built = buildAutomationInput({ ...emptyForm("header-watch"), name: "Headers", url: "https://a.dev", authorized: true });
    if (!built.ok) throw new Error(built.error);
    const automation: Automation = { ...withoutConsent(built.input), id: "1", consecutiveFailures: 0, state: {}, createdBy: "u", createdAt: "" };
    const again = buildAutomationInput(formFromAutomation(automation));
    expect(again.ok && again.input.config).toEqual(built.input.config);
  });
});
