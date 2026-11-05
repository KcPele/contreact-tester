import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AuthType = "siwe" | "credentials";

/**
 * One call in an auth chain. Body/header values support placeholders
 * substituted at runtime:
 *   {{wallet}} {{signature}} {{chainId}} {{fingerprint}} {{message}}
 *   {{step1.<dot.path>}} {{step2.<dot.path>}} … — a field from an EARLIER
 *   step's response, by current step order.
 */
export type AuthStep = {
  id: string;
  name: string;
  path: string;
  body: Record<string, string>;
  /** After this step, sign the message found at messagePath (needs wallet). */
  sign: boolean;
  messagePath: string;
};

/** A complete auth flow: ordered steps, shared headers, token location. */
export type AuthChainConfig = {
  steps: AuthStep[];
  headers: Record<string, string>;
  /** Dot path to the token in the LAST step's response. */
  tokenPath: string;
};

/**
 * A backend profile: everything needed to talk to one backend. Contracts
 * are assigned a profile — share one across contracts or give each its own.
 */
export type BackendProfile = {
  id: string;
  name: string;
  baseUrl: string;
  authType: AuthType;
  flows: Record<AuthType, AuthChainConfig>;
  token: string | null;
  tokenSetAt: number | null;
  tokenExpired: boolean;
  /** URL the OpenAPI spec was last imported from, for one-click refresh. */
  specSourceUrl?: string;
  /** When the spec was last imported or refreshed (epoch ms). */
  specSyncedAt?: number;
};

function defaultSiwe(): AuthChainConfig {
  return {
    steps: [
      {
        id: crypto.randomUUID(),
        name: "Initiate",
        path: "/user/auth/initiate-login",
        body: { walletAddress: "{{wallet}}", appName: "COA Backend" },
        sign: true,
        messagePath: "data.messageToSign",
      },
      {
        id: crypto.randomUUID(),
        name: "Verify signature",
        path: "/user/auth/verify-signature",
        body: {
          walletAddress: "{{wallet}}",
          signature: "{{signature}}",
          chainId: "{{chainId}}",
          fingerprintId: "{{fingerprint}}",
        },
        sign: false,
        messagePath: "",
      },
    ],
    headers: { "x-api-fingerprint": "{{fingerprint}}" },
    tokenPath: "data.token",
  };
}

function defaultCredentials(): AuthChainConfig {
  return {
    steps: [
      {
        id: crypto.randomUUID(),
        name: "Login",
        path: "/auth/login",
        body: { email: "", password: "" },
        sign: false,
        messagePath: "",
      },
    ],
    headers: {},
    tokenPath: "data.token",
  };
}

function makeProfile(name: string): BackendProfile {
  return {
    id: crypto.randomUUID(),
    name,
    baseUrl: "",
    authType: "siwe",
    flows: { siwe: defaultSiwe(), credentials: defaultCredentials() },
    token: null,
    tokenSetAt: null,
    tokenExpired: false,
  };
}

type AuthState = {
  profiles: Record<string, BackendProfile>;
  /** Profile used when a contract has no explicit assignment. */
  defaultProfileId: string;
  /** contractId → profileId */
  assignments: Record<string, string>;
  /** Stable per-browser device id, available as {{fingerprint}}. */
  fingerprint: string;
  /** Last response per auth step this session (keyed by step id). */
  stepResponses: Record<string, unknown>;
  /** Resolve the profile id a contract uses. */
  profileIdFor: (contractId: string | undefined) => string;
  assignBackend: (contractId: string, profileId: string) => void;
  /** Create a profile — blank, or a copy of `sourceId` (fresh step ids). */
  createProfile: (name: string, sourceId?: string) => string;
  renameProfile: (id: string, name: string) => void;
  removeProfile: (id: string) => void;
  updateProfile: (
    id: string,
    patch: Partial<Pick<BackendProfile, "baseUrl" | "authType" | "specSourceUrl" | "specSyncedAt">>
  ) => void;
  setFlow: (
    profileId: string,
    flow: AuthType,
    config: Partial<AuthChainConfig>
  ) => void;
  resetFlow: (profileId: string, flow: AuthType) => void;
  addStep: (profileId: string, flow: AuthType) => void;
  removeStep: (profileId: string, flow: AuthType, id: string) => void;
  updateStep: (
    profileId: string,
    flow: AuthType,
    id: string,
    patch: Partial<Omit<AuthStep, "id">>
  ) => void;
  moveStep: (
    profileId: string,
    flow: AuthType,
    id: string,
    direction: -1 | 1
  ) => void;
  setStepResponse: (id: string, response: unknown) => void;
  setToken: (profileId: string, token: string) => void;
  clearToken: (profileId: string) => void;
  markExpired: (profileId: string) => void;
};

function patchProfile(
  s: { profiles: Record<string, BackendProfile> },
  id: string,
  patch: (profile: BackendProfile) => Partial<BackendProfile>
) {
  const profile = s.profiles[id];
  if (!profile) return s.profiles;
  return { ...s.profiles, [id]: { ...profile, ...patch(profile) } };
}

function patchFlow(
  s: { profiles: Record<string, BackendProfile> },
  profileId: string,
  flow: AuthType,
  patch: (config: AuthChainConfig) => Partial<AuthChainConfig>
) {
  return patchProfile(s, profileId, (profile) => ({
    flows: {
      ...profile.flows,
      [flow]: { ...profile.flows[flow], ...patch(profile.flows[flow]) },
    },
  }));
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => {
      const initial = makeProfile("Default");
      return {
        profiles: { [initial.id]: initial },
        defaultProfileId: initial.id,
        assignments: {},
        fingerprint:
          typeof crypto !== "undefined" ? crypto.randomUUID() : "ct-device",
        stepResponses: {},
        profileIdFor: (contractId) => {
          const { assignments, defaultProfileId, profiles } = get();
          const assigned = contractId ? assignments[contractId] : undefined;
          return assigned && profiles[assigned] ? assigned : defaultProfileId;
        },
        assignBackend: (contractId, profileId) =>
          set((s) => ({
            assignments: { ...s.assignments, [contractId]: profileId },
          })),
        createProfile: (name, sourceId) => {
          const source = sourceId ? get().profiles[sourceId] : undefined;
          const profile = source
            ? {
                ...makeProfile(name),
                baseUrl: source.baseUrl,
                authType: source.authType,
                // Deep-copy flows with fresh step ids so the copy's step
                // responses/bindings never collide with the original.
                flows: Object.fromEntries(
                  Object.entries(source.flows).map(([flow, config]) => [
                    flow,
                    {
                      ...config,
                      headers: { ...config.headers },
                      steps: config.steps.map((step) => ({
                        ...step,
                        id: crypto.randomUUID(),
                        body: { ...step.body },
                      })),
                    },
                  ])
                ) as Record<AuthType, AuthChainConfig>,
              }
            : makeProfile(name);
          set((s) => ({
            profiles: { ...s.profiles, [profile.id]: profile },
          }));
          return profile.id;
        },
        renameProfile: (id, name) =>
          set((s) => ({ profiles: patchProfile(s, id, () => ({ name })) })),
        removeProfile: (id) =>
          set((s) => {
            if (Object.keys(s.profiles).length <= 1) return s;
            const profiles = { ...s.profiles };
            delete profiles[id];
            const fallback =
              s.defaultProfileId === id
                ? Object.keys(profiles)[0]
                : s.defaultProfileId;
            const assignments = Object.fromEntries(
              Object.entries(s.assignments).filter(([, p]) => p !== id)
            );
            return { profiles, defaultProfileId: fallback, assignments };
          }),
        updateProfile: (id, patch) =>
          set((s) => ({ profiles: patchProfile(s, id, () => patch) })),
        setFlow: (profileId, flow, config) =>
          set((s) => ({
            profiles: patchFlow(s, profileId, flow, () => config),
          })),
        resetFlow: (profileId, flow) =>
          set((s) => ({
            profiles: patchFlow(s, profileId, flow, () =>
              flow === "siwe" ? defaultSiwe() : defaultCredentials()
            ),
            stepResponses: {},
          })),
        addStep: (profileId, flow) =>
          set((s) => ({
            profiles: patchFlow(s, profileId, flow, (config) => ({
              steps: [
                ...config.steps,
                {
                  id: crypto.randomUUID(),
                  name: `Step ${config.steps.length + 1}`,
                  path: "/",
                  body: {},
                  sign: false,
                  messagePath: "",
                },
              ],
            })),
          })),
        removeStep: (profileId, flow, id) =>
          set((s) => ({
            profiles: patchFlow(s, profileId, flow, (config) => ({
              steps: config.steps.filter((step) => step.id !== id),
            })),
          })),
        updateStep: (profileId, flow, id, patch) =>
          set((s) => ({
            profiles: patchFlow(s, profileId, flow, (config) => ({
              steps: config.steps.map((step) =>
                step.id === id ? { ...step, ...patch } : step
              ),
            })),
          })),
        moveStep: (profileId, flow, id, direction) =>
          set((s) => ({
            profiles: patchFlow(s, profileId, flow, (config) => {
              const steps = [...config.steps];
              const index = steps.findIndex((step) => step.id === id);
              const target = index + direction;
              if (index === -1 || target < 0 || target >= steps.length) {
                return {};
              }
              [steps[index], steps[target]] = [steps[target], steps[index]];
              return { steps };
            }),
          })),
        setStepResponse: (id, response) =>
          set((s) => ({
            stepResponses: { ...s.stepResponses, [id]: response },
          })),
        setToken: (profileId, token) =>
          set((s) => ({
            profiles: patchProfile(s, profileId, () => ({
              token,
              tokenSetAt: Date.now(),
              tokenExpired: false,
            })),
          })),
        clearToken: (profileId) =>
          set((s) => ({
            profiles: patchProfile(s, profileId, () => ({
              token: null,
              tokenSetAt: null,
              tokenExpired: false,
            })),
          })),
        markExpired: (profileId) =>
          set((s) => ({
            profiles: patchProfile(s, profileId, () => ({
              tokenExpired: true,
            })),
          })),
      };
    },
    {
      name: "ct-auth",
      version: 5,
      partialize: (state) => ({
        profiles: state.profiles,
        defaultProfileId: state.defaultProfileId,
        assignments: state.assignments,
        fingerprint: state.fingerprint,
      }),
      // Older versions stored ONE backend config — wrap it into a "Default"
      // profile so existing setups keep working unchanged.
      migrate: (persisted, version) => {
        type Persisted = Pick<
          AuthState,
          "profiles" | "defaultProfileId" | "assignments" | "fingerprint"
        >;
        if (version >= 5) return persisted as Persisted;

        const state = (persisted ?? {}) as {
          baseUrl?: string;
          authType?: AuthType;
          flows?: Record<AuthType, AuthChainConfig>;
          token?: string | null;
          tokenSetAt?: number | null;
          fingerprint?: string;
          // pre-v4 shapes
          siwe?: {
            steps?: AuthStep[];
            headers?: Record<string, string>;
            tokenPath?: string;
            initiatePath?: string;
            completePath?: string;
            appName?: string;
            initiateBody?: Record<string, string>;
            completeBody?: Record<string, string>;
            messagePath?: string;
          };
          credentials?: {
            path?: string;
            fields?: Record<string, string>;
            tokenPath?: string;
          };
        };

        const profile = makeProfile("Default");
        profile.baseUrl = state.baseUrl ?? "";
        profile.authType = state.authType ?? "siwe";
        profile.token = state.token ?? null;
        profile.tokenSetAt = state.tokenSetAt ?? null;

        if (state.flows) {
          profile.flows = state.flows;
        } else {
          // v0–v3 shapes
          const old = state.siwe;
          if (old?.steps) {
            profile.flows.siwe = {
              steps: old.steps,
              headers: old.headers ?? profile.flows.siwe.headers,
              tokenPath: old.tokenPath ?? profile.flows.siwe.tokenPath,
            };
          } else if (old) {
            const siwe = profile.flows.siwe;
            if (old.initiatePath && old.initiatePath !== "/auth/initiate") {
              siwe.steps[0].path = old.initiatePath;
            }
            if (old.completePath && old.completePath !== "/auth/complete") {
              siwe.steps[1].path = old.completePath;
            }
            if (old.initiateBody) siwe.steps[0].body = old.initiateBody;
            else if (old.appName && old.appName !== "contract-tester") {
              siwe.steps[0].body.appName = old.appName;
            }
            if (old.completeBody) siwe.steps[1].body = old.completeBody;
            if (old.headers) siwe.headers = old.headers;
            if (old.messagePath) siwe.steps[0].messagePath = old.messagePath;
            if (old.tokenPath) siwe.tokenPath = old.tokenPath;
          }
          if (state.credentials?.path) {
            profile.flows.credentials.steps[0].path = state.credentials.path;
          }
          if (state.credentials?.fields) {
            profile.flows.credentials.steps[0].body = state.credentials.fields;
          }
          if (state.credentials?.tokenPath) {
            profile.flows.credentials.tokenPath = state.credentials.tokenPath;
          }
        }

        return {
          profiles: { [profile.id]: profile },
          defaultProfileId: profile.id,
          assignments: {},
          fingerprint: state.fingerprint ?? crypto.randomUUID(),
        };
      },
    }
  )
);

/** Subscribe to the profile a contract uses (assignment ?? default). */
export function useBackendProfile(contractId: string | undefined) {
  return useAuthStore((s) => {
    const assigned = contractId ? s.assignments[contractId] : undefined;
    const id =
      assigned && s.profiles[assigned] ? assigned : s.defaultProfileId;
    return s.profiles[id];
  });
}
