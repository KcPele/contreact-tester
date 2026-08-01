import { describe, expect, it } from "vitest";
import {
  credentialVariableName,
  resolveCredentials,
  resolveMutualTls,
  tlsRedactionValues,
  type CredentialEntry,
} from "./credential-vault";

const PEM_CERT = "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----";
const PEM_KEY = "-----BEGIN PRIVATE KEY-----\nMIIE\n-----END PRIVATE KEY-----";

function entry(overrides: Partial<CredentialEntry> = {}): CredentialEntry {
  return {
    id: "cred-1",
    alias: "payments-token",
    kind: "bearer-token",
    scopeBackendIds: [],
    createdBy: "a@example.test",
    createdAt: "2026-08-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("aliases resolve to one predictable variable", () => {
  it("prefixes by kind so an alias cannot be read as the wrong thing", () => {
    // The same alias in two roles must not collide: a base URL is not a secret.
    expect(credentialVariableName({ alias: "core", kind: "bearer-token" })).toBe(
      "CT_SECRET_CORE"
    );
    expect(credentialVariableName({ alias: "core", kind: "base-url" })).toBe(
      "CT_BASE_URL_CORE"
    );
    expect(credentialVariableName({ alias: "core", kind: "client-certificate" })).toBe(
      "CT_TLS_CERT_CORE"
    );
  });

  it("normalises punctuation the way the runner does", () => {
    expect(credentialVariableName({ alias: "my-api.token", kind: "api-key" })).toBe(
      "CT_SECRET_MY_API_TOKEN"
    );
  });

  it("reports a missing value by variable name rather than failing silently", () => {
    const [resolution] = resolveCredentials([entry()], {});
    expect(resolution).toMatchObject({
      variable: "CT_SECRET_PAYMENTS_TOKEN",
      resolved: false,
      reason: "is not set",
    });
  });

  it("resolves what is present, deterministically ordered", () => {
    const resolved = resolveCredentials(
      [entry({ alias: "z-token" }), entry({ id: "c-2", alias: "a-token" })],
      { CT_SECRET_A_TOKEN: "one", CT_SECRET_Z_TOKEN: "two" }
    );
    expect(resolved.map((item) => item.alias)).toEqual(["a-token", "z-token"]);
    expect(resolved[0].value).toBe("one");
  });
});

describe("mutual TLS", () => {
  const config = { certificateAlias: "CLIENT_CERT", keyAlias: "CLIENT_KEY" };

  it("resolves certificate and key from the environment", () => {
    const result = resolveMutualTls(config, {
      CT_TLS_CERT_CLIENT_CERT: PEM_CERT,
      CT_TLS_KEY_CLIENT_KEY: PEM_KEY,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.material.certificate).toBe(PEM_CERT);
    // Verification stays on unless explicitly disabled — a permissive default
    // would turn mTLS into decoration.
    expect(result.material.rejectUnauthorized).toBe(true);
  });

  it("names every missing variable rather than the first", () => {
    const result = resolveMutualTls(config, {});
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.missing).toEqual(["CT_TLS_CERT_CLIENT_CERT", "CT_TLS_KEY_CLIENT_KEY"]);
  });

  it("rejects material that is not PEM, where the error can still be named", () => {
    // Otherwise this fails deep in the TLS stack with an opaque message.
    const result = resolveMutualTls(config, {
      CT_TLS_CERT_CLIENT_CERT: "not-a-certificate",
      CT_TLS_KEY_CLIENT_KEY: PEM_KEY,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.missing[0]).toContain("not PEM");
  });

  it("only disables verification when asked", () => {
    const result = resolveMutualTls(
      { ...config, allowSelfSigned: true },
      { CT_TLS_CERT_CLIENT_CERT: PEM_CERT, CT_TLS_KEY_CLIENT_KEY: PEM_KEY }
    );
    expect(result.ok && result.material.rejectUnauthorized).toBe(false);
  });

  it("offers certificate material for redaction so it never reaches a report", () => {
    const values = tlsRedactionValues({
      certificate: PEM_CERT,
      key: PEM_KEY,
      rejectUnauthorized: true,
    });
    expect(values).toEqual([PEM_CERT, PEM_KEY]);
  });
});
