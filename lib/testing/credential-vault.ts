import { compareCodeUnits } from "./deterministic-order";

/**
 * One place credentials are named, and no place they are stored.
 *
 * Auth tokens, secret values, RPC URLs, and now client certificates were each
 * resolved by their own convention. That is how a value ends up committed: the
 * rule for one of them was slightly different and nobody noticed.
 *
 * A vault entry is an **alias plus a kind** — never a value. Resolution happens
 * at run time from the process environment, so the same alias means "read it
 * from CI" headlessly and "read it from the server" in the app, and a project
 * carrying an alias carries nothing sensitive.
 */

export type CredentialKind =
  | "bearer-token"
  | "api-key"
  | "basic-password"
  | "rpc-url"
  | "base-url"
  | "client-certificate"
  | "client-key"
  | "ca-bundle";

export type CredentialEntry = {
  id: string;
  /** Stable name a project refers to. Never the value. */
  alias: string;
  kind: CredentialKind;
  description?: string;
  /** Backends this may be used by. Empty means any within the team. */
  scopeBackendIds: string[];
  createdBy: string;
  createdAt: string;
};

/** Prefix per kind, so one alias cannot be resolved as the wrong sort of thing. */
export const CREDENTIAL_ENV_PREFIX: Record<CredentialKind, string> = {
  "bearer-token": "CT_SECRET_",
  "api-key": "CT_SECRET_",
  "basic-password": "CT_SECRET_",
  "rpc-url": "CT_RPC_URL_",
  "base-url": "CT_BASE_URL_",
  "client-certificate": "CT_TLS_CERT_",
  "client-key": "CT_TLS_KEY_",
  "ca-bundle": "CT_TLS_CA_",
};

export function credentialVariableName(entry: Pick<CredentialEntry, "alias" | "kind">): string {
  const normalized = entry.alias
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
  return `${CREDENTIAL_ENV_PREFIX[entry.kind]}${normalized}`;
}

export type CredentialResolution = {
  alias: string;
  variable: string;
  resolved: boolean;
  /** Present only for a resolved entry. Never logged or serialised. */
  value?: string;
  reason?: string;
};

export function resolveCredentials(
  entries: readonly CredentialEntry[],
  environment: Record<string, string | undefined>
): CredentialResolution[] {
  return [...entries]
    .sort((left, right) => compareCodeUnits(left.alias, right.alias))
    .map((entry) => {
      const variable = credentialVariableName(entry);
      const value = environment[variable];
      if (value === undefined || value.length === 0) {
        return { alias: entry.alias, variable, resolved: false, reason: "is not set" };
      }
      return { alias: entry.alias, variable, resolved: true, value };
    });
}

/**
 * Mutual TLS material for one target.
 *
 * PEM text is read from the environment like any other credential, so a
 * certificate is never stored by this app and never travels in a project.
 */
export type MutualTlsMaterial = {
  certificate: string;
  key: string;
  ca?: string;
  /** Off only for a self-signed development target, and stated as such. */
  rejectUnauthorized: boolean;
};

export type MutualTlsConfig = {
  certificateAlias: string;
  keyAlias: string;
  caAlias?: string;
  allowSelfSigned?: boolean;
};

export type MutualTlsResolution =
  | { ok: true; material: MutualTlsMaterial }
  | { ok: false; missing: string[] };

const PEM = /-----BEGIN [A-Z ]+-----/;

export function resolveMutualTls(
  config: MutualTlsConfig,
  environment: Record<string, string | undefined>
): MutualTlsResolution {
  const wanted: CredentialEntry[] = [
    {
      id: "cert",
      alias: config.certificateAlias,
      kind: "client-certificate",
      scopeBackendIds: [],
      createdBy: "",
      createdAt: "",
    },
    {
      id: "key",
      alias: config.keyAlias,
      kind: "client-key",
      scopeBackendIds: [],
      createdBy: "",
      createdAt: "",
    },
    ...(config.caAlias
      ? [
          {
            id: "ca",
            alias: config.caAlias,
            kind: "ca-bundle" as const,
            scopeBackendIds: [],
            createdBy: "",
            createdAt: "",
          },
        ]
      : []),
  ];

  const resolved = resolveCredentials(wanted, environment);
  const missing = resolved
    .filter((entry) => !entry.resolved)
    .map((entry) => entry.variable);
  // A certificate that is not valid PEM would fail deep inside the TLS stack
  // with an opaque error, so the shape is checked here where it can be named.
  const malformed = resolved
    .filter((entry) => entry.resolved && !PEM.test(entry.value ?? ""))
    .map((entry) => `${entry.variable} (not PEM)`);
  if (missing.length > 0 || malformed.length > 0) {
    return { ok: false, missing: [...missing, ...malformed] };
  }

  const byAlias = new Map(resolved.map((entry) => [entry.alias, entry.value ?? ""]));
  return {
    ok: true,
    material: {
      certificate: byAlias.get(config.certificateAlias) ?? "",
      key: byAlias.get(config.keyAlias) ?? "",
      ...(config.caAlias ? { ca: byAlias.get(config.caAlias) } : {}),
      // Verification stays on unless explicitly disabled. A silently permissive
      // default turns mTLS into decoration.
      rejectUnauthorized: !config.allowSelfSigned,
    },
  };
}

/** Redaction values for evidence, so certificate material never reaches a report. */
export function tlsRedactionValues(material: MutualTlsMaterial): string[] {
  return [material.certificate, material.key, ...(material.ca ? [material.ca] : [])].filter(
    (value) => value.length > 0
  );
}
