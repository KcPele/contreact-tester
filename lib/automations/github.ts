import { createHmac, timingSafeEqual } from "node:crypto";
import { branchMatches } from "./branch-match";
import type { AutomationTriggers, GithubCommit } from "./types";

/**
 * GitHub push triggers.
 *
 * Two ways in, same endpoint:
 *  - a repository webhook, verified with `X-Hub-Signature-256`;
 *  - a GitHub Actions step that sends `Authorization: Bearer <secret>`.
 *
 * The per-automation secret is derived (HMAC of the server key and the
 * automation id + version), so it is never stored and rotates by bumping the
 * version.
 */

export function automationSecret(serverKey: string, automationId: string, version: number): string {
  return createHmac("sha256", serverKey).update(`automation:${automationId}:v${version}`).digest("hex");
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function verifyGithubSignature(secret: string, rawBody: string, signatureHeader: string | null): boolean {
  if (!signatureHeader?.startsWith("sha256=")) return false;
  const expected = `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
  return safeEqual(expected, signatureHeader);
}

export function verifyBearer(secret: string, authorization: string | null): boolean {
  if (!authorization?.toLowerCase().startsWith("bearer ")) return false;
  return safeEqual(secret, authorization.slice(7).trim());
}

/** Accepts a GitHub `push` webhook payload or the compact Actions payload. */
export function parsePush(payload: unknown): GithubCommit | null {
  if (!payload || typeof payload !== "object") return null;
  const value = payload as Record<string, unknown>;
  const ref = typeof value.ref === "string" ? value.ref : undefined;
  if (!ref?.startsWith("refs/heads/")) return null;
  const repository =
    typeof value.repository === "string"
      ? value.repository
      : (value.repository as { full_name?: unknown } | undefined)?.full_name;
  const sha = typeof value.after === "string" ? value.after : typeof value.sha === "string" ? value.sha : undefined;
  if (typeof repository !== "string" || !sha) return null;
  const headCommit = value.head_commit as { message?: unknown } | undefined;
  const pusher = (value.pusher as { name?: unknown } | undefined)?.name ?? value.actor;
  return {
    repository,
    branch: ref.slice("refs/heads/".length),
    sha,
    ...(typeof pusher === "string" ? { pusher } : {}),
    ...(typeof headCommit?.message === "string" ? { message: headCommit.message.slice(0, 200) } : {}),
  };
}

export type PushDecision = { run: true } | { run: false; reason: string };

export function decidePush(triggers: AutomationTriggers, enabled: boolean, commit: GithubCommit): PushDecision {
  if (!enabled) return { run: false, reason: "Automation is disabled." };
  if (!triggers.github.enabled) return { run: false, reason: "GitHub trigger is disabled." };
  if (triggers.github.repository && triggers.github.repository.toLowerCase() !== commit.repository.toLowerCase()) {
    return { run: false, reason: `Push was to ${commit.repository}, not ${triggers.github.repository}.` };
  }
  if (!branchMatches(commit.branch, triggers.github.branches)) {
    return { run: false, reason: `Branch ${commit.branch} does not match ${triggers.github.branches.join(", ")}.` };
  }
  if (/^0+$/.test(commit.sha)) return { run: false, reason: "Branch deletion." };
  return { run: true };
}

/** A ready-to-commit `.github/workflows/*.yml` that triggers the automation. */
export function githubActionsWorkflow(input: { name: string; endpoint: string; branches: readonly string[]; secretName: string }): string {
  const branches = input.branches.length ? input.branches : ["main"];
  return `name: ${input.name.replace(/[:#]/g, " ")} audit
on:
  push:
    branches: [${branches.map((branch) => JSON.stringify(branch)).join(", ")}]
  workflow_dispatch:

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - name: Trigger automation and wait for the verdict
        env:
          AUTOMATION_SECRET: \${{ secrets.${input.secretName} }}
        run: |
          response=$(curl -sS -w "\\n%{http_code}" -X POST "${input.endpoint}" \\
            -H "Authorization: Bearer $AUTOMATION_SECRET" \\
            -H "Content-Type: application/json" \\
            -d "{\\"ref\\":\\"$GITHUB_REF\\",\\"sha\\":\\"$GITHUB_SHA\\",\\"repository\\":\\"$GITHUB_REPOSITORY\\",\\"actor\\":\\"$GITHUB_ACTOR\\",\\"wait\\":true}")
          status=$(echo "$response" | tail -n1)
          body=$(echo "$response" | sed '$d')
          echo "$body"
          if [ "$status" -ge 400 ]; then exit 1; fi
          echo "$body" | grep -q '"status":"passed"' || exit 1
`;
}
