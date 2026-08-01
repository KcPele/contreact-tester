import { z } from "zod";

/**
 * Runtime resolution of everything the portable manifest deliberately omits:
 * the target base URL and any secret values.
 *
 * Both come from the process environment only. A manifest can be committed to a
 * repository and reviewed in a pull request without ever carrying a host or a
 * credential, so CI supplies them and nothing else can.
 */

export const BASE_URL_ENV_PREFIX = "CT_BASE_URL_";
export const SECRET_ENV_PREFIX = "CT_SECRET_";
export const RPC_ENV_PREFIX = "CT_RPC_URL_";

/**
 * Mutual TLS aliases, read the same way as everything else.
 *
 * A certificate is a credential, so it follows the credential rule: the
 * environment holds it, a project never does.
 */
export const TLS_CERT_ALIAS = "CLIENT_CERT";
export const TLS_KEY_ALIAS = "CLIENT_KEY";
export const TLS_CA_ALIAS = "CLIENT_CA";

/**
 * Only the shape actually needed. `NodeJS.ProcessEnv` is augmented by Next to
 * require `NODE_ENV`, which would force every caller to fabricate one.
 */
export type CliEnvironment = Record<string, string | undefined>;

export type RuntimeConfigError = {
  variable: string;
  reason: string;
};

export type RuntimeConfigResult = {
  baseUrl: string;
  secrets: Record<string, string>;
  errors: RuntimeConfigError[];
};

const baseUrlSchema = z
  .string()
  .trim()
  .min(1)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }, "must be an absolute http(s) URL");

/**
 * `my-api` → `CT_BASE_URL_MY_API`. Uppercased, non-alphanumerics collapsed to
 * underscores, so an opaque reference maps to a predictable variable name.
 */
export function environmentVariableName(prefix: string, reference: string): string {
  const normalized = reference
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
  return `${prefix}${normalized}`;
}

export function resolveRuntimeConfig(
  input: {
    baseUrlReference: string;
    secretAliases: readonly string[];
  },
  environment: CliEnvironment
): RuntimeConfigResult {
  const errors: RuntimeConfigError[] = [];
  const baseUrlVariable = environmentVariableName(
    BASE_URL_ENV_PREFIX,
    input.baseUrlReference
  );
  const rawBaseUrl = environment[baseUrlVariable];
  const parsedBaseUrl = baseUrlSchema.safeParse(rawBaseUrl ?? "");
  if (!parsedBaseUrl.success) {
    errors.push({
      variable: baseUrlVariable,
      reason: rawBaseUrl === undefined
        ? "is not set"
        : (parsedBaseUrl.error.issues[0]?.message ?? "is invalid"),
    });
  }

  const secrets: Record<string, string> = {};
  for (const alias of input.secretAliases) {
    const variable = environmentVariableName(SECRET_ENV_PREFIX, alias);
    const value = environment[variable];
    if (value === undefined || value.length === 0) {
      errors.push({ variable, reason: "is not set" });
      continue;
    }
    secrets[alias] = value;
  }

  return {
    baseUrl: parsedBaseUrl.success ? parsedBaseUrl.data : "",
    secrets,
    errors,
  };
}
