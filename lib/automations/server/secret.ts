import "server-only";

import { automationSecret } from "../github";

/** Server key used to derive per-automation GitHub secrets. */
export function serverAutomationKey(): string | null {
  const key = process.env.AUTOMATION_SECRET_KEY?.trim() || process.env.JWT_SECRET?.trim();
  return key && key.length >= 16 ? key : null;
}

export function secretFor(automation: { id: string; secretVersion: number }): string | null {
  const key = serverAutomationKey();
  return key ? automationSecret(key, automation.id, automation.secretVersion) : null;
}
