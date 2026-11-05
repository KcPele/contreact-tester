import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FRONTEND_CHECK_CATALOGUE } from "@/lib/audit/frontend/frontend-audit";

const DETAIL: Record<string, string> = {
  "client-secrets": "API keys, private keys and secret-named NEXT_PUBLIC_/VITE_ variables in bundles and inline scripts.",
  "exposed-files": ".env, .git, .DS_Store and package.json served publicly.",
  csp: "Missing CSP, unsafe-inline, unsafe-eval and wildcard script sources.",
  "page-headers": "HSTS, framing, nosniff, Referrer-Policy, Permissions-Policy, x-powered-by.",
  "source-maps": "Production .map files that reveal original source.",
  markup: "SRI on third-party scripts, mixed content, noopener, __NEXT_DATA__ leaks.",
  "cookie-flags": "Secure, HttpOnly and SameSite on cookies the page sets.",
};

export function FrontendChecksInfo() {
  return (
    <Card>
      <CardHeader><CardTitle>What is checked</CardTitle></CardHeader>
      <CardContent>
        <ul className="grid gap-3 sm:grid-cols-2">
          {FRONTEND_CHECK_CATALOGUE.map((check) => (
            <li key={check.id} className="rounded-lg border p-3">
              <p className="text-sm font-medium">{check.label}</p>
              <p className="text-xs text-muted-foreground">{DETAIL[check.id]}</p>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
