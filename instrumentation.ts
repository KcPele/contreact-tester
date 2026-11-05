/**
 * Optional in-process scheduler for self-hosted, single-instance deployments.
 * Enable with AUTOMATIONS_INTERNAL_TICK=true. Serverless hosts should call
 * POST /api/automations/tick from a cron instead.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.AUTOMATIONS_INTERNAL_TICK !== "true") return;
  const { tickAutomations } = await import("@/lib/automations/server/runner");
  const globalTick = globalThis as unknown as { __ctAutomationTick?: ReturnType<typeof setInterval> };
  if (globalTick.__ctAutomationTick) return;
  globalTick.__ctAutomationTick = setInterval(() => {
    tickAutomations().catch(() => undefined);
  }, 60_000);
}
