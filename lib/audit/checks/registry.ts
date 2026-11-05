import { authBypassCheck } from "./auth";
import type { BackendCheck } from "./context";
import { corsCheck } from "./cors";
import {
  contentTypeCheck,
  cookieFlagsCheck,
  infoDisclosureCheck,
  securityHeadersCheck,
  transportCheck,
} from "./headers";
import { injectionCheck } from "./injection";
import { httpMethodsCheck } from "./methods";
import { openRedirectCheck } from "./open-redirect";
import { rateLimitCheck } from "./rate-limit";
import { sensitiveDataCheck } from "./sensitive-data";

export const BACKEND_CHECKS: readonly BackendCheck[] = [
  authBypassCheck,
  sensitiveDataCheck,
  injectionCheck,
  corsCheck,
  securityHeadersCheck,
  cookieFlagsCheck,
  transportCheck,
  openRedirectCheck,
  rateLimitCheck,
  httpMethodsCheck,
  infoDisclosureCheck,
  contentTypeCheck,
];

export const BACKEND_CHECK_IDS = BACKEND_CHECKS.map((check) => check.id);

/** What the UI shows when picking checks — no functions, safe to import client-side. */
export const BACKEND_CHECK_CATALOGUE = BACKEND_CHECKS.map(({ id, label, description, active }) => ({
  id,
  label,
  description,
  active,
}));

/** Runs on scheduled automations by default: everything but the burst test. */
export const DEFAULT_BACKEND_CHECKS = BACKEND_CHECK_IDS.filter((id) => id !== "rate-limit");
