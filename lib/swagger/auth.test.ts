import { describe, expect, test } from "vitest";
import type { BackendProfile } from "@/lib/stores/auth-store";
import { canApplyBasicAuthSuggestion } from "./auth";

const profile: BackendProfile = {
  id: "backend",
  name: "Backend",
  baseUrl: "",
  authType: "siwe",
  token: null,
  tokenSetAt: null,
  tokenExpired: false,
  flows: {
    siwe: { steps: [], headers: {}, tokenPath: "data.token" },
    credentials: {
      headers: {},
      tokenPath: "data.token",
      steps: [
        {
          id: "login",
          name: "Login",
          path: "/auth/login",
          body: { email: "", password: "" },
          sign: false,
          messagePath: "",
        },
      ],
    },
  },
};

describe("canApplyBasicAuthSuggestion", () => {
  test("only suggests credentials for an untouched default flow", () => {
    expect(canApplyBasicAuthSuggestion(profile, true)).toBe(true);
    expect(
      canApplyBasicAuthSuggestion(
        {
          ...profile,
          flows: {
            ...profile.flows,
            credentials: {
              ...profile.flows.credentials,
              tokenPath: "access_token",
            },
          },
        },
        true
      )
    ).toBe(false);
    expect(canApplyBasicAuthSuggestion(profile, false)).toBe(false);
  });
});
