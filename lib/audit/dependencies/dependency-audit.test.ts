import { describe, expect, it } from "vitest";
import { runDependencyAudit } from "./dependency-audit";
import { parseLockfile } from "./lockfile";
import type { OsvClient } from "./osv";

const PNPM_V9 = `lockfileVersion: '9.0'

packages:

  '@babel/core@7.29.7':
    resolution: {integrity: sha512-x}

  lodash@4.17.15:
    resolution: {integrity: sha512-y}

snapshots:

  lodash@4.17.15: {}
`;

const PNPM_V6 = `lockfileVersion: '6.0'

packages:

  /next@14.0.0(react@18.2.0):
    resolution: {integrity: sha512-z}
`;

const YARN = `# yarn lockfile v1

"lodash@^4.17.0", lodash@^4.17.15:
  version "4.17.15"
  resolved "https://registry.yarnpkg.com/lodash/-/lodash-4.17.15.tgz"

"@scope/pkg@^1.0.0":
  version "1.2.3"
`;

const NPM = JSON.stringify({ lockfileVersion: 3, packages: { "": { name: "app" }, "node_modules/lodash": { version: "4.17.15" }, "node_modules/a/node_modules/@x/y": { version: "2.0.0" } } });

describe("parseLockfile", () => {
  it("reads pnpm v9 and v6", () => {
    expect(parseLockfile(PNPM_V9).packages).toEqual([{ name: "@babel/core", version: "7.29.7" }, { name: "lodash", version: "4.17.15" }]);
    expect(parseLockfile(PNPM_V6).packages).toEqual([{ name: "next", version: "14.0.0" }]);
  });
  it("reads yarn v1, npm and package.json", () => {
    expect(parseLockfile(YARN).packages).toEqual([{ name: "lodash", version: "4.17.15" }, { name: "@scope/pkg", version: "1.2.3" }]);
    expect(parseLockfile(NPM).packages).toEqual([{ name: "lodash", version: "4.17.15" }, { name: "@x/y", version: "2.0.0" }]);
    const json = parseLockfile(JSON.stringify({ dependencies: { next: "^14.0.0" }, devDependencies: { vitest: "~4.1.6" } }));
    expect(json).toMatchObject({ format: "package-json", approximate: true });
    expect(json.packages).toEqual([{ name: "next", version: "14.0.0" }, { name: "vitest", version: "4.1.6" }]);
  });
  it("rejects unknown files", () => {
    expect(() => parseLockfile("hello")).toThrow();
  });
});

describe("runDependencyAudit", () => {
  const osv: OsvClient = {
    queryBatch: async (packages) => packages.map((entry) => (entry.name === "lodash" ? ["GHSA-p6mc-m468-83gw"] : [])),
    vulnerability: async (id) => ({
      id,
      summary: "Prototype Pollution in lodash",
      aliases: ["CVE-2020-8203"],
      database_specific: { severity: "HIGH", cwe_ids: ["CWE-1321"] },
      affected: [{ package: { name: "lodash", ecosystem: "npm" }, ranges: [{ events: [{ introduced: "3.7.0" }, { fixed: "4.17.19" }, { fixed: "4.17.20" }] }] }],
    }),
  };

  it("turns OSV hits into graded findings with fix versions", async () => {
    const report = await runDependencyAudit({ text: PNPM_V9, osv });
    expect(report.kind).toBe("dependencies");
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({ severity: "high", target: "lodash@4.17.15", cwe: "CWE-1321", remediation: "Upgrade lodash to 4.17.20 or later." });
    expect(report.findings[0]!.detail).toContain("CVE-2020-8203");
    expect(report.facts.vulnerablePackages).toBe("1");
  });
});
