import { BACKEND_CHECK_CATALOGUE } from "@/lib/audit/checks/registry";
import { FRONTEND_CHECK_CATALOGUE } from "@/lib/audit/frontend/frontend-audit";
import { SPEC_RULE_CATALOGUE } from "@/lib/audit/spec/spec-audit";
import { EXPORT_FORMATS } from "@/lib/audit/export";
import { AUTOMATION_TYPES, AUTOMATION_TYPE_META } from "@/lib/automations/types";
import type { DocDetail } from "../detail-types";

export const SECURITY_AUDITS_DETAIL: DocDetail = {
  slug: "security-audits",
  overviewSectionId: "security-audits",
  title: "Security audits",
  description:
    "Scan backend endpoints and deployed frontends for security weaknesses, get a graded report, compare scans, and export the result.",
  intro: [
    "Audits send a small, bounded set of non-destructive probes to targets you are authorised to test, and grade what comes back. Every scan requires an explicit authorisation confirmation, and the server refuses private-network targets in production unless `AUDIT_ALLOW_PRIVATE_TARGETS=true`.",
    "Mutating endpoints (POST, PUT, PATCH, DELETE) are never replayed. They get an OPTIONS baseline and only passive or preflight checks, so a scan cannot create, change or delete data.",
  ],
  sections: [
    {
      id: "backend-checks",
      title: "Backend checks",
      paragraphs: ["Pick targets from a saved backend (its OpenAPI-imported endpoints) or paste URLs. Each check is tagged active (sends extra probes) or passive (reads the baseline response only)."],
      table: {
        columns: ["Check", "Mode", "What it looks for"],
        rows: BACKEND_CHECK_CATALOGUE.map((check) => [check.label, check.active ? "active" : "passive", check.description]),
      },
      note: "A scan sends at most 400 requests, three targets at a time. Unreachable targets mark their checks skipped, never passed.",
    },
    {
      id: "frontend-checks",
      title: "Frontend audits",
      paragraphs: [
        "Point the audit at a deployed page. It detects the framework (Next.js, TanStack Start, Remix, Nuxt, Astro, SvelteKit, Vite, CRA), then reads the page, up to six same-origin bundles, their source maps, and a handful of well-known files.",
      ],
      items: FRONTEND_CHECK_CATALOGUE.map((check) => ({ term: check.label, text: `Check id \`${check.id}\`.` })),
    },
    {
      id: "spec-audit",
      title: "OpenAPI spec audit",
      paragraphs: [
        "A static review of the contract itself, with no traffic sent: operations without security, API keys or secrets in query strings, strings and numbers without bounds, request objects open to mass assignment, undocumented 401/403/429 responses, guessable integer ids, and plain-HTTP servers. Use a backend's imported spec URL, any URL, a file, or a paste.",
      ],
      items: SPEC_RULE_CATALOGUE.map((rule) => ({ term: rule.label, text: `Rule id \`${rule.id}\`.` })),
    },
    {
      id: "dependency-audit",
      title: "Dependency audit",
      paragraphs: [
        "Paste or upload package-lock.json, pnpm-lock.yaml, yarn.lock or package.json. Every locked npm package is checked against OSV.dev (GitHub advisories and CVEs), with the fixed version to upgrade to. Only names and versions leave the server. A bare package.json is checked at the lowest version each range allows, so its results are approximate.",
      ],
    },
    {
      id: "owasp-coverage",
      title: "OWASP coverage",
      paragraphs: [
        "Each report maps its checks to the OWASP API Security Top 10 (backend and spec audits) or the OWASP Top 10 (frontend and dependency audits), and marks every category as having issues, tested clean, or not tested. The matrix is included in Markdown and HTML exports.",
      ],
    },
    {
      id: "grading",
      title: "Scores and grades",
      paragraphs: [
        "The score starts at 100 and subtracts a weight per finding (critical 25, high 12, medium 5, low 2, info 0). Repeats of the same check are discounted, so one missing header across forty endpoints cannot outweigh a single critical. Any critical finding caps the grade at D.",
        "Finding ids are stable across scans, so each report shows what is new, resolved, and still open since the last scan of the same target. Triage decisions (accepted risk, false positive, fixed) follow the finding id.",
      ],
    },
    {
      id: "exports",
      title: "Exporting reports",
      table: {
        columns: ["Format", "Extension"],
        rows: EXPORT_FORMATS.map((format) => [format.label, `.${format.extension}`]),
      },
      note: "HTML and PDF exports take their colours from the live theme tokens in globals.css, so a re-themed app produces matching reports.",
    },
    {
      id: "ai-review",
      title: "AI security review",
      paragraphs: [
        "With AI configured, a report can produce an executive summary, ranked top risks, a prioritised remediation plan, and fix snippets for your framework. Only titles, details and targets (without query strings) are sent — never evidence or credentials — and anything citing a finding id that does not exist is dropped.",
      ],
    },
  ],
};

export const AUTOMATIONS_DETAIL: DocDetail = {
  slug: "automations",
  overviewSectionId: "automations",
  title: "Automations",
  description: "Run audits and checks on a schedule or on every GitHub push, with webhook notifications and run history.",
  intro: [
    "An automation is a stored job for your team. It runs manually, on an interval, or when GitHub reports a push, records its result (keeping the newest 50 runs), and notifies a webhook on failure, on every change, or always.",
  ],
  sections: [
    {
      id: "types",
      title: "Automation types",
      items: AUTOMATION_TYPES.map((type) => ({ term: AUTOMATION_TYPE_META[type].label, text: AUTOMATION_TYPE_META[type].description })),
    },
    {
      id: "scheduling",
      title: "Scheduling",
      paragraphs: [
        "Serverless hosts have no long-lived timer, so something must advance the clock. Either call the tick endpoint from a cron, or set `AUTOMATIONS_INTERNAL_TICK=true` on a single self-hosted instance to tick in-process every minute.",
      ],
      code: 'curl -X POST "$APP_URL/api/automations/tick" -H "Authorization: Bearer $SCHEDULER_TOKEN"',
    },
    {
      id: "github",
      title: "Running on GitHub push",
      paragraphs: [
        "Enable “Run on GitHub push”, optionally restrict it to one repository and to branch patterns (`main`, `release/*`, `feature/**`). The automation page then shows two ways to connect.",
      ],
      steps: [
        "Webhook: add a repository webhook with the payload URL and secret shown, content type application/json, push events only. Deliveries are verified with X-Hub-Signature-256 and answered immediately.",
        "GitHub Actions: store the secret as CT_AUTOMATION_SECRET and commit the generated workflow. It waits for the verdict and fails the job when the automation fails — a security gate on your pipeline.",
      ],
      note: "Secrets are derived from AUTOMATION_SECRET_KEY (or JWT_SECRET) and never stored. Rotate secret invalidates the old one immediately.",
    },
    {
      id: "setup",
      title: "Server setup",
      paragraphs: ["Automations persist in Postgres. After upgrading, run `pnpm db:push` to create the `automations` and `automation_runs` tables."],
    },
  ],
};
