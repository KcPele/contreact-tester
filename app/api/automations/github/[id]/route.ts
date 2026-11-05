import { jsonError, jsonOk } from "@/lib/api-helpers";
import { decidePush, parsePush, verifyBearer, verifyGithubSignature } from "@/lib/automations/github";
import { runAutomationNow } from "@/lib/automations/server/runner";
import { secretFor } from "@/lib/automations/server/secret";
import { getAutomation } from "@/lib/automations/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_BODY = 1_000_000;

/**
 * GitHub push receiver. Accepts a repository webhook (HMAC-signed) or a call
 * from GitHub Actions (bearer secret). Webhooks get an immediate 202 so GitHub
 * does not time out; Actions can pass `wait: true` to block on the verdict and
 * fail the job when the automation fails.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const raw = await request.text();
  if (raw.length > MAX_BODY) return jsonError("Payload too large", 413);
  const automation = /^[0-9a-f-]{36}$/i.test(id) ? await getAutomation(id) : null;
  // Same response for unknown ids and bad signatures — no enumeration.
  const secret = automation ? secretFor(automation) : null;
  const signed = secret !== null && verifyGithubSignature(secret, raw, request.headers.get("x-hub-signature-256"));
  const bearer = secret !== null && verifyBearer(secret, request.headers.get("authorization"));
  if (!automation || (!signed && !bearer)) return jsonError("Invalid signature", 401);

  const event = request.headers.get("x-github-event");
  if (event === "ping") return jsonOk({ pong: true });
  if (signed && event && event !== "push") return jsonOk({ skipped: `Ignoring ${event} event` }, 202);

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return jsonError("Invalid JSON", 400);
  }
  const commit = parsePush(payload);
  if (!commit) return jsonOk({ skipped: "Not a branch push" }, 202);
  const decision = decidePush(automation.triggers, automation.enabled, commit);
  if (!decision.run) return jsonOk({ skipped: decision.reason }, 202);

  const wait = bearer && (payload as { wait?: unknown }).wait === true;
  if (wait) {
    const run = await runAutomationNow(automation, "github", commit);
    return jsonOk({ status: run.status, summary: run.summary, runId: run.id });
  }
  void runAutomationNow(automation, "github", commit);
  return jsonOk({ queued: true }, 202);
}
