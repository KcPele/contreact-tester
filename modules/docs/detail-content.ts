import { AI_TESTING_DETAIL, PROJECT_PORTABILITY_DETAIL } from "./details/ai-and-portability";
import { ASSERTIONS_DETAIL } from "./details/assertions";
import { AUTOMATIONS_DETAIL, SECURITY_AUDITS_DETAIL } from "./details/audits-automations";
import {
  REPORTS_QUALITY_DETAIL,
  RUNNING_TESTS_DETAIL,
  SUITES_WORKFLOWS_DETAIL,
  TEST_GENERATION_DETAIL,
} from "./details/automated-testing";
import {
  BACKEND_AUTH_DETAIL,
  ENDPOINT_CONFIGURATION_DETAIL,
  OPENAPI_IMPORT_DETAIL,
} from "./details/backend-configuration";
import { CONTRACT_INTERACTIONS_DETAIL } from "./details/contracts";
import { CONTRACT_TESTING_DETAIL } from "./details/contract-testing";
import { headlessTestingDetail } from "./details/headless-testing";
import { API_CONTRACTS_DETAIL } from "./details/api-contracts";
import { OPERATIONS_DETAIL } from "./details/operations";
import { SPECIALISED_TESTING_DETAIL } from "./details/specialised-testing";
import { GETTING_STARTED_DETAIL } from "./details/getting-started";
import { GLOSSARY_DETAIL } from "./details/reference-glossary";
import { LIMITS_DETAIL } from "./details/reference-limits";
import { SECURITY_MODEL_DETAIL } from "./details/reference-security";
import { ROBUST_TESTING_DETAIL } from "./details/robust-testing";
import type { DocDetail } from "./detail-types";

export const DOC_DETAILS = [
  GETTING_STARTED_DETAIL,
  CONTRACT_INTERACTIONS_DETAIL,
  CONTRACT_TESTING_DETAIL,
  BACKEND_AUTH_DETAIL,
  ENDPOINT_CONFIGURATION_DETAIL,
  OPENAPI_IMPORT_DETAIL,
  TEST_GENERATION_DETAIL,
  ASSERTIONS_DETAIL,
  SUITES_WORKFLOWS_DETAIL,
  RUNNING_TESTS_DETAIL,
  REPORTS_QUALITY_DETAIL,
  ROBUST_TESTING_DETAIL,
  API_CONTRACTS_DETAIL,
  OPERATIONS_DETAIL,
  SPECIALISED_TESTING_DETAIL,
  SECURITY_AUDITS_DETAIL,
  AUTOMATIONS_DETAIL,
  GLOSSARY_DETAIL,
  LIMITS_DETAIL,
  SECURITY_MODEL_DETAIL,
  AI_TESTING_DETAIL,
  PROJECT_PORTABILITY_DETAIL,
  headlessTestingDetail,
] as const satisfies readonly DocDetail[];

export type DocDetailSlug = (typeof DOC_DETAILS)[number]["slug"];

export function getDocDetail(slug: string): DocDetail | undefined {
  return DOC_DETAILS.find((detail) => detail.slug === slug);
}

export function nextDocDetail(slug: string): DocDetail | undefined {
  const index = DOC_DETAILS.findIndex((detail) => detail.slug === slug);
  return index >= 0 ? DOC_DETAILS[index + 1] : undefined;
}
