import { describe, expect, it } from "vitest";
import { defineAbilityFor } from "@/lib/auth/abilities";
import type { SpecDiffReport } from "@/lib/spec-diff/types";
import {
  checkDeprecationPolicy,
  deprecationView,
  proposeVersion,
  requiredBump,
  type Deprecation,
} from "./lifecycle";

const now = new Date("2026-07-31T00:00:00.000Z");

function report(overrides: Partial<SpecDiffReport> = {}): SpecDiffReport {
  return {
    schemaVersion: 1,
    changes: [],
    breaking: 0,
    additive: 0,
    neutral: 0,
    compared: 1,
    unchecked: [],
    ...overrides,
  };
}

describe("versions are derived, not chosen", () => {
  it("requires a major bump for a breaking change", () => {
    expect(requiredBump(report({ breaking: 1 }))).toBe("major");
    expect(requiredBump(report({ additive: 1 }))).toBe("minor");
    expect(requiredBump(report())).toBe("patch");
  });

  it("proposes the version the diff demands", () => {
    expect(proposeVersion({ current: "1.4.2", report: report({ breaking: 2 }) })).toMatchObject({
      proposed: "2.0.0",
      bump: "major",
    });
    expect(proposeVersion({ current: "1.4.2", report: report({ additive: 1 }) })).toMatchObject({
      proposed: "1.5.0",
    });
  });

  it("rejects a version that under-numbers a breaking change", () => {
    // The failure this prevents: shipping a breaking change as a patch, so
    // every consumer's version range picks it up automatically.
    const proposal = proposeVersion({
      current: "1.4.2",
      report: report({ breaking: 1 }),
      requested: "1.4.3",
    });
    expect(proposal.rejected).toBe("1.4.3");
    expect(proposal.proposed).toBe("2.0.0");
  });

  it("allows over-numbering, which is a judgement call", () => {
    const proposal = proposeVersion({
      current: "1.4.2",
      report: report({ additive: 1 }),
      requested: "2.0.0",
    });
    expect(proposal.rejected).toBeUndefined();
    expect(proposal.proposed).toBe("2.0.0");
  });

  it("treats an unparseable current version as 0.0.0 rather than failing", () => {
    expect(proposeVersion({ current: "not-a-version", report: report({ breaking: 1 }) })
      .proposed).toBe("1.0.0");
  });
});

describe("deprecation windows", () => {
  function deprecation(overrides: Partial<Deprecation> = {}): Deprecation {
    return {
      id: "dep-1",
      operationKey: "GET /posts/{id}",
      deprecatedAt: "2026-06-01T00:00:00.000Z",
      sunsetAt: "2026-09-01T00:00:00.000Z",
      reason: "Replaced by /v2/posts/{id}",
      declaredBy: "admin",
      ...overrides,
    };
  }

  it("counts down to the sunset date", () => {
    const view = deprecationView(deprecation(), { now, stillPresent: true });
    expect(view.status).toBe("deprecated");
    expect(view.daysRemaining).toBe(32);
    expect(view.overdue).toBe(false);
  });

  it("flags an expired window that is still shipping", () => {
    const view = deprecationView(deprecation({ sunsetAt: "2026-07-01T00:00:00.000Z" }), {
      now,
      stillPresent: true,
    });
    expect(view.status).toBe("sunset");
    expect(view.overdue).toBe(true);
  });

  it("is not overdue once the operation is actually gone", () => {
    const view = deprecationView(deprecation({ sunsetAt: "2026-07-01T00:00:00.000Z" }), {
      now,
      stillPresent: false,
    });
    expect(view.overdue).toBe(false);
  });
});

describe("the deprecation policy gate", () => {
  const removal = report({
    breaking: 1,
    changes: [
      {
        kind: "operation-removed",
        impact: "breaking",
        operationKey: "GET /posts/{id}",
        method: "GET",
        path: "/posts/{id}",
        location: "operation",
        detail: "removed",
      },
    ],
  });

  it("flags a removal that was never deprecated", () => {
    const issues = checkDeprecationPolicy({ report: removal, deprecations: [], now });
    expect(issues).toHaveLength(1);
    expect(issues[0].detail).toContain("without ever being deprecated");
  });

  it("flags a removal before its sunset date", () => {
    const issues = checkDeprecationPolicy({
      report: removal,
      deprecations: [
        {
          id: "dep-1",
          operationKey: "GET /posts/{id}",
          deprecatedAt: "2026-06-01T00:00:00.000Z",
          sunsetAt: "2026-09-01T00:00:00.000Z",
          reason: "later",
          declaredBy: "admin",
        },
      ],
      now,
    });
    expect(issues[0].detail).toContain("before its sunset date");
  });

  it("allows a removal after a completed window", () => {
    expect(
      checkDeprecationPolicy({
        report: removal,
        deprecations: [
          {
            id: "dep-1",
            operationKey: "GET /posts/{id}",
            deprecatedAt: "2026-01-01T00:00:00.000Z",
            sunsetAt: "2026-07-01T00:00:00.000Z",
            reason: "done",
            declaredBy: "admin",
          },
        ],
        now,
      })
    ).toEqual([]);
  });
});

describe("who may change a contract", () => {
  it("lets a member author but not publish", () => {
    const ability = defineAbilityFor({ role: "member" });
    expect(ability.can("create", "TestCase")).toBe(true);
    expect(ability.can("run", "Run")).toBe(true);
    expect(ability.can("publish", "ApiContract")).toBe(false);
    expect(ability.can("deprecate", "Deprecation")).toBe(false);
    expect(ability.can("approve-production", "Run")).toBe(false);
  });

  it("lets an admin do the irreversible things", () => {
    const ability = defineAbilityFor({ role: "admin" });
    expect(ability.can("publish", "ApiContract")).toBe(true);
    expect(ability.can("deprecate", "Deprecation")).toBe(true);
    expect(ability.can("approve-production", "Run")).toBe(true);
  });

  it("lets everyone read", () => {
    expect(defineAbilityFor({ role: "member" }).can("read", "ApiContract")).toBe(true);
  });
});
