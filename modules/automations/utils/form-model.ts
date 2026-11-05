import type { AuditSeverity, ScanTarget } from "@/lib/audit/types";
import {
  AUTOMATION_TYPE_META,
  automationInputSchema,
  type Automation,
  type AutomationInput,
  type AutomationType,
} from "@/lib/automations/types";

/** Flat, string-friendly form state for every automation type. */
export type AutomationForm = {
  type: AutomationType;
  name: string;
  description: string;
  enabled: boolean;
  // shared target fields
  url: string;
  failOn: AuditSeverity;
  minScore: number;
  // security-scan
  subject: string;
  targets: ScanTarget[];
  checkIds: string[];
  // uptime
  method: "GET" | "HEAD";
  expectStatus: number;
  maxLatencyMs: number;
  contains: string;
  // ssl
  host: string;
  port: number;
  warnDays: number;
  // header-watch
  headers: string;
  // test-suite
  backendId: string;
  suiteId: string;
  // triggers
  scheduleEnabled: boolean;
  intervalMinutes: number;
  githubEnabled: boolean;
  repository: string;
  branches: string;
  // notify
  webhookUrl: string;
  notifyOn: "always" | "on-failure" | "on-change";
  authorized: boolean;
};

export const DEFAULT_WATCHED_HEADERS = "content-security-policy, strict-transport-security, x-frame-options, access-control-allow-origin, server";

export function emptyForm(type: AutomationType = "security-scan"): AutomationForm {
  return {
    type, name: "", description: "", enabled: true,
    url: "", failOn: "high", minScore: 0,
    subject: "", targets: [], checkIds: [],
    method: "GET", expectStatus: 200, maxLatencyMs: 2_000, contains: "",
    host: "", port: 443, warnDays: 21,
    headers: DEFAULT_WATCHED_HEADERS,
    backendId: "", suiteId: "",
    scheduleEnabled: true, intervalMinutes: 60,
    githubEnabled: false, repository: "", branches: "main",
    webhookUrl: "", notifyOn: "on-failure", authorized: false,
  };
}

const list = (value: string) => value.split(/[\s,]+/).map((entry) => entry.trim()).filter(Boolean);

function configFor(form: AutomationForm) {
  switch (form.type) {
    case "security-scan":
      return { type: form.type, subject: form.subject || form.targets[0]?.url || "", targets: form.targets, ...(form.checkIds.length ? { checkIds: form.checkIds } : {}), failOn: form.failOn, minScore: form.minScore };
    case "frontend-audit":
    case "spec-audit":
    case "dependency-audit":
      return { type: form.type, url: form.url, failOn: form.failOn, minScore: form.minScore };
    case "uptime":
      return { type: form.type, url: form.url, method: form.method, expectStatus: form.expectStatus, maxLatencyMs: form.maxLatencyMs, ...(form.contains ? { contains: form.contains } : {}) };
    case "ssl-expiry":
      return { type: form.type, host: form.host.replace(/^https?:\/\//, "").replace(/\/.*$/, ""), port: form.port, warnDays: form.warnDays };
    case "header-watch":
      return { type: form.type, url: form.url, headers: list(form.headers) };
    case "test-suite":
      return { type: form.type, backendId: form.backendId, ...(form.suiteId ? { suiteId: form.suiteId } : {}) };
  }
}

export type FormResult = { ok: true; input: AutomationInput } | { ok: false; error: string };

export function buildAutomationInput(form: AutomationForm): FormResult {
  const parsed = automationInputSchema.safeParse({
    name: form.name.trim() || AUTOMATION_TYPE_META[form.type].label,
    ...(form.description ? { description: form.description } : {}),
    enabled: form.enabled,
    config: configFor(form),
    triggers: {
      schedule: { enabled: form.scheduleEnabled, intervalMinutes: form.intervalMinutes },
      github: { enabled: form.githubEnabled, ...(form.repository ? { repository: form.repository.trim() } : {}), branches: list(form.branches) },
    },
    notify: { ...(form.webhookUrl ? { webhookUrl: form.webhookUrl } : {}), on: form.notifyOn },
    authorized: form.authorized,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.filter((part) => part !== "config").join(".");
    if (issue?.path[0] === "authorized") return { ok: false, error: "Confirm you are authorised to test this target." };
    if (form.type === "security-scan" && issue?.path.includes("targets")) return { ok: false, error: "Add at least one target URL or import a backend's endpoints." };
    if (issue?.path.includes("url")) return { ok: false, error: "Enter a valid http(s) URL." };
    return { ok: false, error: `${path ? `${path}: ` : ""}${issue?.message ?? "Invalid automation"}` };
  }
  return { ok: true, input: parsed.data };
}

/** Inverse of buildAutomationInput, for editing. */
export function formFromAutomation(automation: Automation): AutomationForm {
  const base = emptyForm(automation.config.type);
  const form: AutomationForm = {
    ...base,
    name: automation.name,
    description: automation.description ?? "",
    enabled: automation.enabled,
    scheduleEnabled: automation.triggers.schedule.enabled,
    intervalMinutes: automation.triggers.schedule.intervalMinutes,
    githubEnabled: automation.triggers.github.enabled,
    repository: automation.triggers.github.repository ?? "",
    branches: automation.triggers.github.branches.join(", "),
    webhookUrl: automation.notify.webhookUrl ?? "",
    notifyOn: automation.notify.on,
    authorized: true,
  };
  const config = automation.config;
  switch (config.type) {
    case "security-scan":
      return { ...form, subject: config.subject, targets: config.targets, checkIds: config.checkIds ?? [], failOn: config.failOn, minScore: config.minScore };
    case "frontend-audit":
    case "spec-audit":
    case "dependency-audit":
      return { ...form, url: config.url, failOn: config.failOn, minScore: config.minScore };
    case "uptime":
      return { ...form, url: config.url, method: config.method, expectStatus: config.expectStatus, maxLatencyMs: config.maxLatencyMs, contains: config.contains ?? "" };
    case "ssl-expiry":
      return { ...form, host: config.host, port: config.port, warnDays: config.warnDays };
    case "header-watch":
      return { ...form, url: config.url, headers: config.headers.join(", ") };
    case "test-suite":
      return { ...form, backendId: config.backendId, suiteId: config.suiteId ?? "" };
  }
}
