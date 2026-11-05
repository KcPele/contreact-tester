import { SECRET_PATTERNS } from "../checks/sensitive-data";
import type { CheckFinding } from "../checks/context";
import type { ProbeResponse, Prober } from "../types";
import { inlineScripts, scriptRefs, type ScriptRef } from "./detect";

export type FrontendCheckContext = {
  pageUrl: string;
  page: ProbeResponse;
  scripts: ScriptRef[];
  send: Prober;
  framework: string | null;
};

export type FrontendCheck = {
  id: string;
  label: string;
  run: (context: FrontendCheckContext) => Promise<Array<CheckFinding & { target?: string }>> | Array<CheckFinding & { target?: string }>;
};

const A05 = "A05:2021 Security Misconfiguration";

export const cspCheck: FrontendCheck = {
  id: "csp",
  label: "Content Security Policy",
  run: ({ page }) => {
    const csp = page.headers["content-security-policy"];
    if (!csp) {
      return [{ title: "No Content-Security-Policy", severity: "medium", confidence: "confirmed", owasp: A05, cwe: "CWE-693",
        detail: "Any injected script runs with full page privileges.",
        remediation: "Add a nonce-based CSP. Next.js: set it in middleware/proxy with a per-request nonce." }];
    }
    const findings: CheckFinding[] = [];
    const script = csp.match(/script-src([^;]*)/i)?.[1] ?? csp.match(/default-src([^;]*)/i)?.[1] ?? "";
    if (/'unsafe-inline'/.test(script) && !/'nonce-|'strict-dynamic'/.test(script)) {
      findings.push({ title: "CSP allows 'unsafe-inline' scripts", severity: "medium", confidence: "confirmed", owasp: A05, cwe: "CWE-79",
        detail: "Inline script injection is not mitigated by this policy.", evidence: `script-src${script}`,
        remediation: "Replace 'unsafe-inline' with nonces or hashes plus 'strict-dynamic'." });
    }
    if (/'unsafe-eval'/.test(script)) {
      findings.push({ title: "CSP allows 'unsafe-eval'", severity: "low", confidence: "confirmed", owasp: A05, cwe: "CWE-95",
        detail: "eval() and new Function() remain available to injected code.", remediation: "Remove 'unsafe-eval' (only dev builds need it)." });
    }
    if (/(^|\s)(\*|https:|http:)(\s|$)/.test(script)) {
      findings.push({ title: "CSP script-src allows any host", severity: "medium", confidence: "confirmed", owasp: A05, cwe: "CWE-693",
        detail: "A wildcard or scheme-only source lets scripts load from anywhere.", remediation: "List exact script origins." });
    }
    return findings;
  },
};

export const pageHeadersCheck: FrontendCheck = {
  id: "page-headers",
  label: "Browser security headers",
  run: ({ page, pageUrl }) => {
    const findings: CheckFinding[] = [];
    const h = page.headers;
    if (pageUrl.startsWith("https://") && !h["strict-transport-security"]) {
      findings.push({ title: "Missing HSTS", severity: "medium", confidence: "confirmed", owasp: A05, cwe: "CWE-319",
        detail: "First visits can be downgraded to HTTP.", remediation: "Send Strict-Transport-Security with a long max-age." });
    }
    if (!h["x-frame-options"] && !/frame-ancestors/i.test(h["content-security-policy"] ?? "")) {
      findings.push({ title: "Page can be framed (clickjacking)", severity: "medium", confidence: "confirmed", owasp: A05, cwe: "CWE-1021",
        detail: "No X-Frame-Options or frame-ancestors directive.", remediation: "Send `frame-ancestors 'none'` or X-Frame-Options: DENY." });
    }
    if (h["x-content-type-options"] !== "nosniff") {
      findings.push({ title: "Missing X-Content-Type-Options", severity: "low", confidence: "confirmed", owasp: A05, cwe: "CWE-693",
        detail: "Browsers may MIME-sniff responses.", remediation: "Send `X-Content-Type-Options: nosniff`." });
    }
    if (!h["referrer-policy"]) {
      findings.push({ title: "Missing Referrer-Policy", severity: "low", confidence: "confirmed", owasp: A05, cwe: "CWE-200",
        detail: "Full URLs (including tokens in query strings) may leak to third parties.", remediation: "Send `Referrer-Policy: strict-origin-when-cross-origin`." });
    }
    if (!h["permissions-policy"]) {
      findings.push({ title: "Missing Permissions-Policy", severity: "info", confidence: "confirmed", owasp: A05,
        detail: "Powerful browser features are not explicitly restricted.", remediation: "Send a Permissions-Policy disabling unused features." });
    }
    const powered = h["x-powered-by"];
    if (powered) {
      findings.push({ title: `Framework disclosed: ${powered}`, severity: "info", confidence: "confirmed", owasp: A05, cwe: "CWE-200",
        detail: `x-powered-by: ${powered}`, remediation: "Next.js: set `poweredByHeader: false` in next.config." });
    }
    return findings;
  },
};

export const sourceMapCheck: FrontendCheck = {
  id: "source-maps",
  label: "Exposed source maps",
  run: async ({ scripts, send }) => {
    const sameOrigin = scripts.filter((script) => !script.crossOrigin).slice(0, 3);
    for (const script of sameOrigin) {
      const map = await send({ method: "GET", url: `${script.src.split("?")[0]}.map` });
      if (map.status === 200 && /^\s*\{\s*"version"\s*:\s*3/.test(map.body)) {
        return [{ title: "Production source maps are public", severity: "medium", confidence: "confirmed", owasp: A05, cwe: "CWE-540",
          target: `${script.src}.map`, detail: "Original source, comments and internal paths can be downloaded.",
          remediation: "Disable public source maps (Next.js: `productionBrowserSourceMaps: false`) or upload them privately to your error tracker." }];
      }
    }
    return [];
  },
};

const SECRET_ENV_NAME = /(NEXT_PUBLIC|VITE|REACT_APP|PUBLIC|NUXT_PUBLIC)_[A-Z0-9_]*(SECRET|PRIVATE|PASSWORD|SERVICE_ROLE|ADMIN)[A-Z0-9_]*/;

function scanText(text: string, where: string) {
  const findings: Array<CheckFinding & { target?: string }> = [];
  for (const entry of SECRET_PATTERNS) {
    const match = text.match(entry.pattern);
    if (!match) continue;
    findings.push({ title: `${entry.label} shipped to the browser`, severity: entry.severity, confidence: "likely",
      owasp: "A02:2021 Cryptographic Failures", cwe: "CWE-798", target: where,
      detail: `Client-side code contains what looks like a ${entry.label.toLowerCase()}.`,
      evidence: `${match[0].slice(0, 8)}… (redacted)`, remediation: "Remove it from client code, move it server-side and rotate it now." });
  }
  const env = text.match(SECRET_ENV_NAME);
  if (env) {
    findings.push({ title: `Secret-named public env var: ${env[0]}`, severity: "high", confidence: "review",
      owasp: "A02:2021 Cryptographic Failures", cwe: "CWE-798", target: where,
      detail: "Public-prefixed env vars are inlined into the bundle for everyone to read.",
      remediation: "Drop the public prefix and read the value only in server code." });
  }
  return findings;
}

export const clientSecretsCheck: FrontendCheck = {
  id: "client-secrets",
  label: "Secrets in client bundles",
  run: async ({ page, pageUrl, scripts, send }) => {
    const findings = inlineScripts(page.body).flatMap((script) => scanText(script, `${pageUrl} (inline script)`));
    for (const script of scripts.filter((entry) => !entry.crossOrigin).slice(0, 6)) {
      const bundle = await send({ method: "GET", url: script.src });
      if (bundle.status === 200) findings.push(...scanText(bundle.body, script.src));
    }
    const seen = new Set<string>();
    return findings.filter((finding) => (seen.has(finding.title) ? false : (seen.add(finding.title), true)));
  },
};

const EXPOSED_FILES: Array<{ path: string; signature: RegExp; label: string }> = [
  { path: "/.env", signature: /^[A-Z_][A-Z0-9_]*=/m, label: ".env file" },
  { path: "/.env.local", signature: /^[A-Z_][A-Z0-9_]*=/m, label: ".env.local file" },
  { path: "/.git/HEAD", signature: /^ref: refs\//, label: "Git repository" },
  { path: "/.DS_Store", signature: /Bud1/, label: ".DS_Store listing" },
  { path: "/package.json", signature: /"dependencies"\s*:/, label: "package.json" },
];

export const exposedFilesCheck: FrontendCheck = {
  id: "exposed-files",
  label: "Exposed files",
  run: async ({ pageUrl, send }) => {
    const origin = new URL(pageUrl).origin;
    const results = await Promise.all(EXPOSED_FILES.map(async (file) => ({ file, response: await send({ method: "GET", url: `${origin}${file.path}` }) })));
    return results
      .filter(({ file, response }) => response.status === 200 && file.signature.test(response.body.slice(0, 2_000)))
      .map(({ file }) => ({ title: `${file.label} is publicly readable`, severity: file.path.includes(".env") || file.path.includes(".git") ? "critical" as const : "medium" as const,
        confidence: "confirmed" as const, owasp: A05, cwe: "CWE-538", target: `${origin}${file.path}`,
        detail: `${file.path} is served to anyone.`, remediation: `Block ${file.path} at the server/CDN and rotate anything it contained.` }));
  },
};

export const markupCheck: FrontendCheck = {
  id: "markup",
  label: "Markup hygiene",
  run: ({ page, pageUrl, scripts }) => {
    const findings: CheckFinding[] = [];
    const missingSri = scripts.filter((script) => script.crossOrigin && !script.integrity);
    if (missingSri.length) {
      findings.push({ title: `${missingSri.length} third-party script(s) without SRI`, severity: "low", confidence: "confirmed",
        owasp: "A08:2021 Software and Data Integrity Failures", cwe: "CWE-353",
        detail: missingSri.slice(0, 3).map((script) => script.src).join(", "),
        remediation: "Add integrity and crossorigin attributes, or self-host the script." });
    }
    if (pageUrl.startsWith("https://") && /\b(src|href)=["']http:\/\//i.test(page.body)) {
      findings.push({ title: "Mixed content", severity: "medium", confidence: "likely", owasp: A05, cwe: "CWE-319",
        detail: "The HTTPS page references http:// resources.", remediation: "Load every sub-resource over HTTPS." });
    }
    const blank = [...page.body.matchAll(/<a\b[^>]*target=["']_blank["'][^>]*>/gi)].filter((match) => !/rel=["'][^"']*noopener/i.test(match[0]));
    if (blank.length) {
      findings.push({ title: `${blank.length} target=_blank link(s) without rel=noopener`, severity: "info", confidence: "confirmed",
        owasp: A05, cwe: "CWE-1022", detail: "Older browsers expose window.opener to the linked page.", remediation: "Add rel=\"noopener noreferrer\"." });
    }
    const nextData = page.body.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
    if (nextData && /"(password|secret|token|apiKey|api_key|email)"\s*:/i.test(nextData)) {
      findings.push({ title: "Sensitive keys in __NEXT_DATA__", severity: "medium", confidence: "review",
        owasp: "A01:2021 Broken Access Control", cwe: "CWE-200",
        detail: "getServerSideProps/getStaticProps output is public; it contains sensitive-looking fields.",
        remediation: "Return only what the page renders from data-fetching functions." });
    }
    return findings;
  },
};

export const FRONTEND_CHECKS: readonly FrontendCheck[] = [
  clientSecretsCheck,
  exposedFilesCheck,
  cspCheck,
  pageHeadersCheck,
  sourceMapCheck,
  markupCheck,
];

export { scriptRefs };
