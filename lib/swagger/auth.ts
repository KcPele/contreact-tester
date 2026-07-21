import type { BackendProfile } from "@/lib/stores/auth-store";

export function canApplyBasicAuthSuggestion(
  profile: BackendProfile | undefined,
  basicAuthDetected: boolean
): boolean {
  const flow = profile?.flows.credentials;
  const step = flow?.steps[0];
  return Boolean(
    basicAuthDetected &&
      profile?.authType === "siwe" &&
      !profile.token &&
      flow?.steps.length === 1 &&
      Object.keys(flow.headers).length === 0 &&
      flow.tokenPath === "data.token" &&
      step?.name === "Login" &&
      step.path === "/auth/login" &&
      step.sign === false &&
      step.body.email === "" &&
      step.body.password === ""
  );
}
