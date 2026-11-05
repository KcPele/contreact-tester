import {
  Bot,
  FileCode2,
  FileDown,
  GitBranch,
  Globe,
  Import,
  ListChecks,
  ScanSearch,
  ShieldCheck,
  Workflow,
  type LucideIcon,
} from "lucide-react";

export type LandingItem = {
  icon: LucideIcon;
  title: string;
  description: string;
  href: string;
};

export const HERO = {
  eyebrow: "For API, frontend & smart-contract teams",
  title: "Audit, test and automate your APIs before your users find the gaps.",
  description:
    "Tester scans your backend and frontend for security issues, runs your endpoint tests, and re-runs both on a schedule or on every GitHub push. Reports export to PDF, SARIF, JUnit and more.",
  primary: { label: "Start an audit", href: "/audits" },
  secondary: { label: "How it works", href: "#how-it-works" },
};

export const FEATURES: LandingItem[] = [
  {
    icon: ScanSearch,
    title: "Backend security scans",
    description:
      "Probe every endpoint for missing security headers, CORS mistakes, auth bypass, injection, open redirects and leaked secrets — graded and mapped to the OWASP API Top 10.",
    href: "/audits/backend",
  },
  {
    icon: Globe,
    title: "Frontend audits",
    description:
      "Detect Next.js, TanStack Start, Remix, Nuxt, Astro and more, then check CSP, exposed source maps, client-side secrets and files that should never be public.",
    href: "/audits/frontend",
  },
  {
    icon: ShieldCheck,
    title: "Spec & dependency audits",
    description:
      "Lint OpenAPI documents for missing auth and unbounded inputs, and check lockfiles against the OSV vulnerability database.",
    href: "/audits/spec",
  },
  {
    icon: ListChecks,
    title: "Endpoint testing",
    description:
      "Generate deterministic tests from your spec, group them into suites, and track every run with assertions you can read.",
    href: "/testing",
  },
  {
    icon: Workflow,
    title: "Automations & GitHub triggers",
    description:
      "Schedule scans, uptime, SSL-expiry and header watches, or run any automation on push with a signed webhook or GitHub Actions.",
    href: "/automations",
  },
  {
    icon: Bot,
    title: "AI insights",
    description:
      "Summarise a report, prioritise fixes and draft new tests — grounded in your real findings, never invented ones.",
    href: "/audits/reports",
  },
];

export const STEPS: LandingItem[] = [
  {
    icon: Import,
    title: "Connect a backend",
    description: "Import OpenAPI, Swagger, Postman or a HAR recording, and set up sign-in once.",
    href: "/backends",
  },
  {
    icon: ScanSearch,
    title: "Run an audit",
    description: "Scan endpoints, your frontend, the spec and dependencies. Triage the findings.",
    href: "/audits",
  },
  {
    icon: ListChecks,
    title: "Lock it in with tests",
    description: "Turn known-good behaviour into suites that fail the moment it regresses.",
    href: "/testing",
  },
  {
    icon: GitBranch,
    title: "Automate it",
    description: "Re-run on a schedule or every push, and get notified only when something changes.",
    href: "/automations",
  },
];

export const EXPORT_FORMATS = ["PDF", "HTML", "SARIF", "JUnit", "CSV", "Markdown", "JSON"];

export const WORKBENCH = {
  icon: FileCode2,
  title: "Still a smart-contract workbench",
  description:
    "Paste an ABI to get an Etherscan-style interaction page, call your backend, and drag signature fields straight onto contract inputs.",
  cta: { label: "Open the workbench", href: "/dashboard" },
};

export const EXPORTS_ICON = FileDown;

export const DONATION = {
  ens: "kcpele.eth",
  address: "0xE56D10CCC8671dC2E2De8e84e6D2b1f5Bdd803d0",
  short: "0xE56D…03d0",
};
