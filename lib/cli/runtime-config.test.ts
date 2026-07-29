import { describe, expect, it } from "vitest";
import {
  environmentVariableName,
  resolveRuntimeConfig,
  BASE_URL_ENV_PREFIX,
  SECRET_ENV_PREFIX,
} from "./runtime-config";

describe("environmentVariableName", () => {
  it("normalizes an opaque reference to a predictable variable", () => {
    expect(environmentVariableName(BASE_URL_ENV_PREFIX, "my-api")).toBe("CT_BASE_URL_MY_API");
    expect(environmentVariableName(BASE_URL_ENV_PREFIX, "  staging.core  ")).toBe("CT_BASE_URL_STAGING_CORE");
    expect(environmentVariableName(SECRET_ENV_PREFIX, "admin token")).toBe("CT_SECRET_ADMIN_TOKEN");
  });

  it("collapses repeated separators and trims edges", () => {
    expect(environmentVariableName(SECRET_ENV_PREFIX, "--a--b--")).toBe("CT_SECRET_A_B");
  });
});

describe("resolveRuntimeConfig", () => {
  it("resolves the base URL and every declared secret", () => {
    const result = resolveRuntimeConfig(
      { baseUrlReference: "my-api", secretAliases: ["admin-token"] },
      { CT_BASE_URL_MY_API: "https://api.example.test", CT_SECRET_ADMIN_TOKEN: "s3cret" }
    );

    expect(result.errors).toEqual([]);
    expect(result.baseUrl).toBe("https://api.example.test");
    expect(result.secrets).toEqual({ "admin-token": "s3cret" });
  });

  it("reports a missing base URL instead of running against nothing", () => {
    const result = resolveRuntimeConfig(
      { baseUrlReference: "my-api", secretAliases: [] },
      {}
    );

    expect(result.errors).toEqual([{ variable: "CT_BASE_URL_MY_API", reason: "is not set" }]);
  });

  it("rejects a non-absolute or non-http base URL", () => {
    const relative = resolveRuntimeConfig(
      { baseUrlReference: "api", secretAliases: [] },
      { CT_BASE_URL_API: "/not-absolute" }
    );
    expect(relative.errors[0].variable).toBe("CT_BASE_URL_API");

    const wrongProtocol = resolveRuntimeConfig(
      { baseUrlReference: "api", secretAliases: [] },
      { CT_BASE_URL_API: "file:///etc/passwd" }
    );
    expect(wrongProtocol.errors).toHaveLength(1);
  });

  it("reports every missing secret, not just the first", () => {
    const result = resolveRuntimeConfig(
      { baseUrlReference: "api", secretAliases: ["one", "two"] },
      { CT_BASE_URL_API: "https://api.example.test" }
    );

    expect(result.errors.map((error) => error.variable)).toEqual([
      "CT_SECRET_ONE",
      "CT_SECRET_TWO",
    ]);
  });

  it("treats an empty secret as missing", () => {
    const result = resolveRuntimeConfig(
      { baseUrlReference: "api", secretAliases: ["one"] },
      { CT_BASE_URL_API: "https://api.example.test", CT_SECRET_ONE: "" }
    );

    expect(result.errors).toEqual([{ variable: "CT_SECRET_ONE", reason: "is not set" }]);
  });
});
