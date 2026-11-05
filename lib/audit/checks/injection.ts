import { isHtml, truncate, withQuery, type BackendCheck, type CheckFinding } from "./context";

/** Database and runtime error signatures that should never reach a client. */
const ERROR_SIGNATURES: Array<{ pattern: RegExp; label: string; injection: boolean }> = [
  { pattern: /SQL syntax.*MySQL|You have an error in your SQL syntax/i, label: "MySQL", injection: true },
  { pattern: /PG::SyntaxError|syntax error at or near|unterminated quoted string/i, label: "PostgreSQL", injection: true },
  { pattern: /SQLITE_ERROR|sqlite3\.OperationalError/i, label: "SQLite", injection: true },
  { pattern: /ORA-\d{5}/, label: "Oracle", injection: true },
  { pattern: /Microsoft OLE DB|SqlException|Unclosed quotation mark/i, label: "SQL Server", injection: true },
  { pattern: /MongoError|CastError: Cast to ObjectId/i, label: "MongoDB", injection: true },
  { pattern: /at [\w$.<>]+ \(\/?[\w./-]+\.(js|ts):\d+:\d+\)/, label: "Node.js stack trace", injection: false },
  { pattern: /Traceback \(most recent call last\)/, label: "Python traceback", injection: false },
  { pattern: /at [\w.$]+\([\w]+\.java:\d+\)/, label: "Java stack trace", injection: false },
  { pattern: /Fatal error:.*on line \d+|Warning: .* in \/.*\.php/i, label: "PHP error", injection: false },
];

function signature(body: string) {
  return ERROR_SIGNATURES.find((entry) => entry.pattern.test(body));
}

const MARKER = "ctaudit7x";

/**
 * Sends a quote and a harmless HTML marker in a query parameter. Neither can
 * change data; both reveal whether input reaches a query or a page unescaped.
 */
export const injectionCheck: BackendCheck = {
  id: "injection",
  label: "Input handling",
  description: "Error leakage, SQL/NoSQL error signatures and unescaped reflection from a benign probe.",
  active: true,
  run: async ({ target, baseline, send, safeMethod }) => {
    const findings: CheckFinding[] = [];
    const baselineSignature = signature(baseline.body);
    if (baselineSignature) {
      findings.push({
        title: `${baselineSignature.label} error exposed`,
        severity: "medium",
        confidence: "confirmed",
        owasp: "API8:2023 Security Misconfiguration",
        cwe: "CWE-209",
        detail: "The normal response already contains internal error detail.",
        evidence: truncate(baseline.body.match(baselineSignature.pattern)?.[0] ?? ""),
        remediation: "Return a generic error body and log the detail server-side.",
      });
    }
    if (!safeMethod) return findings;

    const url = new URL(target.url);
    const parameter = [...url.searchParams.keys()][0] ?? "q";
    const quoted = await send({
      method: target.method,
      url: withQuery(target.url, parameter, `${url.searchParams.get(parameter) ?? "1"}'"`),
      headers: target.headers,
    });
    if (!quoted.error) {
      const hit = signature(quoted.body);
      if (hit && hit !== baselineSignature) {
        findings.push({
          title: hit.injection ? `Possible ${hit.label} injection via "${parameter}"` : `${hit.label} leaked on malformed input`,
          severity: hit.injection ? "high" : "medium",
          confidence: hit.injection ? "likely" : "confirmed",
          owasp: hit.injection ? "API8:2023 / A03:2021 Injection" : "API8:2023 Security Misconfiguration",
          cwe: hit.injection ? "CWE-89" : "CWE-209",
          detail: `A single quote in "${parameter}" produced a ${hit.label} error.`,
          evidence: truncate(quoted.body.match(hit.pattern)?.[0] ?? ""),
          remediation: hit.injection
            ? "Use parameterised queries for every value derived from the request."
            : "Catch errors at the boundary and return a generic message.",
        });
      } else if (quoted.status >= 500 && baseline.status < 500) {
        findings.push({
          title: `Malformed "${parameter}" causes a server error`,
          severity: "low",
          confidence: "likely",
          owasp: "API8:2023 Security Misconfiguration",
          cwe: "CWE-20",
          detail: `Quote characters turned ${baseline.status} into ${quoted.status}.`,
          remediation: "Validate input and answer 400 instead of failing.",
        });
      }
    }

    const reflected = await send({
      method: target.method,
      url: withQuery(target.url, parameter, `<${MARKER}>`),
      headers: target.headers,
    });
    if (!reflected.error && reflected.body.includes(`<${MARKER}>`)) {
      const html = isHtml(reflected);
      findings.push({
        title: html ? `Reflected XSS via "${parameter}"` : `Unescaped reflection of "${parameter}"`,
        severity: html ? "high" : "low",
        confidence: html ? "likely" : "review",
        owasp: "A03:2021 Injection",
        cwe: "CWE-79",
        detail: html
          ? "HTML markup sent in the query came back unescaped in an HTML response."
          : "Markup is echoed verbatim; harmless as JSON but dangerous if ever rendered.",
        remediation: "Encode output for its context and validate input against a schema.",
      });
    }
    return findings;
  },
};
