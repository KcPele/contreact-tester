import { z } from "zod";
import { scanTargetSchema } from "@/lib/audit/schemas";
import { AUDIT_SEVERITIES } from "@/lib/audit/types";

/**
 * Automations: user-defined jobs that run against a backend or frontend on a
 * schedule, on demand, or when code is pushed to GitHub.
 */

export const AUTOMATION_TYPES = [
  "security-scan",
  "frontend-audit",
  "uptime",
  "ssl-expiry",
  "header-watch",
  "test-suite",
  "spec-audit",
  "dependency-audit",
] as const;
export type AutomationType = (typeof AUTOMATION_TYPES)[number];

const severity = z.enum(AUDIT_SEVERITIES);
const httpsOrHttp = z.url({ protocol: /^https?$/ }).max(2_048);

export const automationConfigSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("security-scan"),
    subject: z.string().min(1).max(2_048),
    targets: z.array(scanTargetSchema).min(1).max(50),
    checkIds: z.array(z.string().max(60)).max(30).optional(),
    /** Fail the run when any finding is at or above this severity. */
    failOn: severity.default("high"),
    /** Fail when the score drops below this. */
    minScore: z.number().int().min(0).max(100).default(0),
  }),
  z.object({
    type: z.literal("frontend-audit"),
    url: httpsOrHttp,
    failOn: severity.default("high"),
    minScore: z.number().int().min(0).max(100).default(0),
  }),
  z.object({
    type: z.literal("uptime"),
    url: httpsOrHttp,
    method: z.enum(["GET", "HEAD"]).default("GET"),
    expectStatus: z.number().int().min(100).max(599).default(200),
    maxLatencyMs: z.number().int().min(50).max(60_000).default(2_000),
    /** Optional text the body must contain. */
    contains: z.string().max(200).optional(),
  }),
  z.object({
    type: z.literal("ssl-expiry"),
    host: z.string().min(1).max(253).regex(/^[a-z0-9.-]+$/i),
    port: z.number().int().min(1).max(65_535).default(443),
    warnDays: z.number().int().min(1).max(365).default(21),
  }),
  z.object({
    type: z.literal("header-watch"),
    url: httpsOrHttp,
    /** Headers whose value must not change between runs. */
    headers: z.array(z.string().max(100)).min(1).max(30),
  }),
  z.object({
    type: z.literal("spec-audit"),
    /** OpenAPI/Swagger document URL. */
    url: httpsOrHttp,
    failOn: severity.default("high"),
    minScore: z.number().int().min(0).max(100).default(0),
  }),
  z.object({
    type: z.literal("dependency-audit"),
    /** Raw lockfile or package.json URL, e.g. raw.githubusercontent.com/…/pnpm-lock.yaml. */
    url: httpsOrHttp,
    failOn: severity.default("high"),
    minScore: z.number().int().min(0).max(100).default(0),
  }),
  z.object({
    type: z.literal("test-suite"),
    backendId: z.string().min(1).max(160),
    suiteId: z.string().max(160).optional(),
  }),
]);
export type AutomationConfig = z.infer<typeof automationConfigSchema>;

export const automationTriggersSchema = z.object({
  schedule: z.object({
    enabled: z.boolean().default(false),
    intervalMinutes: z.number().int().min(5).max(10_080).default(60),
  }),
  github: z.object({
    enabled: z.boolean().default(false),
    /** owner/name; pushes from other repositories are ignored. */
    repository: z.string().max(200).regex(/^[\w.-]+\/[\w.-]+$/).optional(),
    /** Branch names or globs (`release/*`). Empty means every branch. */
    branches: z.array(z.string().min(1).max(200)).max(20).default([]),
  }),
});
export type AutomationTriggers = z.infer<typeof automationTriggersSchema>;

export const automationNotifySchema = z.object({
  webhookUrl: z.url().refine((value) => value.startsWith("https://"), "Webhooks must use https").optional(),
  on: z.enum(["always", "on-failure", "on-change"]).default("on-failure"),
});
export type AutomationNotify = z.infer<typeof automationNotifySchema>;

export const automationInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).optional(),
  enabled: z.boolean().default(true),
  config: automationConfigSchema,
  triggers: automationTriggersSchema,
  notify: automationNotifySchema.default({ on: "on-failure" }),
  /** Required for scanning types: the operator is authorised to test the target. */
  authorized: z.literal(true),
});
export type AutomationInput = z.infer<typeof automationInputSchema>;

/** The stored shape: the consent flag is checked at the boundary, not kept. */
export function withoutConsent(input: AutomationInput): Omit<AutomationInput, "authorized"> {
  const copy: Partial<AutomationInput> = { ...input };
  delete copy.authorized;
  return copy as Omit<AutomationInput, "authorized">;
}

export type AutomationStatus = "passed" | "failed" | "error";
export type AutomationTrigger = "manual" | "schedule" | "github";

export type GithubCommit = { repository: string; branch: string; sha: string; pusher?: string; message?: string };

export type Automation = Omit<AutomationInput, "authorized"> & {
  id: string;
  lastRunAt?: string;
  lastStatus?: AutomationStatus;
  consecutiveFailures: number;
  /** Persisted state between runs, e.g. the header baseline. */
  state: Record<string, unknown>;
  createdBy: string;
  createdAt: string;
};

export type AutomationRun = {
  id: string;
  automationId: string;
  trigger: AutomationTrigger;
  status: AutomationStatus;
  summary: string;
  metrics: Record<string, number | string>;
  commit?: GithubCommit;
  startedAt: string;
  durationMs: number;
  /** Full audit report for scan-type automations. */
  report?: unknown;
};

export const AUTOMATION_TYPE_META: Record<AutomationType, { label: string; description: string; scope: "backend" | "frontend" | "both" }> = {
  "security-scan": { label: "Backend security scan", description: "Runs the endpoint security checks and fails on new high-severity findings.", scope: "backend" },
  "frontend-audit": { label: "Frontend audit", description: "Audits a deployed Next.js / TanStack / React site for leaks and weak headers.", scope: "frontend" },
  uptime: { label: "Uptime & latency", description: "Checks a URL answers with the expected status within a latency budget.", scope: "both" },
  "ssl-expiry": { label: "TLS certificate expiry", description: "Warns before the certificate on a host expires.", scope: "both" },
  "header-watch": { label: "Header drift watch", description: "Alerts when security-relevant response headers change.", scope: "both" },
  "test-suite": { label: "API test suite", description: "Runs a stored test suite from the Testing workspace.", scope: "backend" },
  "spec-audit": { label: "OpenAPI spec audit", description: "Re-reads your OpenAPI document and fails when the contract gets weaker.", scope: "backend" },
  "dependency-audit": { label: "Dependency audit", description: "Checks a lockfile for known vulnerabilities (OSV.dev) — ideal on every push.", scope: "both" },
};
