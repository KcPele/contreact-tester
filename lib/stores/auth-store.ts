import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AuthType = "siwe" | "credentials";

/**
 * One call in an auth chain. Body/header values support placeholders
 * substituted at runtime:
 *   {{wallet}} {{signature}} {{chainId}} {{fingerprint}} {{message}}
 *   {{step1.<dot.path>}} {{step2.<dot.path>}} … — a field from an EARLIER
 *   step's response, by current step order.
 * A value that is exactly one placeholder keeps its type (e.g. {{chainId}}
 * is sent as a number).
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

type AuthState = {
  baseUrl: string;
  authType: AuthType;
  /** Both auth flows are editable step chains. */
  flows: Record<AuthType, AuthChainConfig>;
  /** Stable per-browser device id, available as {{fingerprint}}. */
  fingerprint: string;
  /** Last response per auth step this session (keyed by step id). */
  stepResponses: Record<string, unknown>;
  token: string | null;
  tokenSetAt: number | null;
  tokenExpired: boolean;
  markExpired: () => void;
  setBaseUrl: (url: string) => void;
  setAuthType: (type: AuthType) => void;
  setFlow: (flow: AuthType, config: Partial<AuthChainConfig>) => void;
  resetFlow: (flow: AuthType) => void;
  addStep: (flow: AuthType) => void;
  removeStep: (flow: AuthType, id: string) => void;
  updateStep: (
    flow: AuthType,
    id: string,
    patch: Partial<Omit<AuthStep, "id">>
  ) => void;
  /** Move a step up/down — its saved response moves with it (keyed by id). */
  moveStep: (flow: AuthType, id: string, direction: -1 | 1) => void;
  setStepResponse: (id: string, response: unknown) => void;
  setToken: (token: string) => void;
  clearToken: () => void;
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      baseUrl: "",
      authType: "siwe",
      flows: { siwe: defaultSiwe(), credentials: defaultCredentials() },
      fingerprint:
        typeof crypto !== "undefined" ? crypto.randomUUID() : "ct-device",
      stepResponses: {},
      token: null,
      tokenSetAt: null,
      tokenExpired: false,
      markExpired: () => set({ tokenExpired: true }),
      setBaseUrl: (baseUrl) => set({ baseUrl: baseUrl.trim() }),
      setAuthType: (authType) => set({ authType }),
      setFlow: (flow, config) =>
        set((s) => ({
          flows: { ...s.flows, [flow]: { ...s.flows[flow], ...config } },
        })),
      resetFlow: (flow) =>
        set((s) => ({
          flows: {
            ...s.flows,
            [flow]: flow === "siwe" ? defaultSiwe() : defaultCredentials(),
          },
          stepResponses: {},
        })),
      addStep: (flow) =>
        set((s) => ({
          flows: {
            ...s.flows,
            [flow]: {
              ...s.flows[flow],
              steps: [
                ...s.flows[flow].steps,
                {
                  id: crypto.randomUUID(),
                  name: `Step ${s.flows[flow].steps.length + 1}`,
                  path: "/",
                  body: {},
                  sign: false,
                  messagePath: "",
                },
              ],
            },
          },
        })),
      removeStep: (flow, id) =>
        set((s) => ({
          flows: {
            ...s.flows,
            [flow]: {
              ...s.flows[flow],
              steps: s.flows[flow].steps.filter((step) => step.id !== id),
            },
          },
        })),
      updateStep: (flow, id, patch) =>
        set((s) => ({
          flows: {
            ...s.flows,
            [flow]: {
              ...s.flows[flow],
              steps: s.flows[flow].steps.map((step) =>
                step.id === id ? { ...step, ...patch } : step
              ),
            },
          },
        })),
      moveStep: (flow, id, direction) =>
        set((s) => {
          const steps = [...s.flows[flow].steps];
          const index = steps.findIndex((step) => step.id === id);
          const target = index + direction;
          if (index === -1 || target < 0 || target >= steps.length) return s;
          [steps[index], steps[target]] = [steps[target], steps[index]];
          return {
            flows: { ...s.flows, [flow]: { ...s.flows[flow], steps } },
          };
        }),
      setStepResponse: (id, response) =>
        set((s) => ({
          stepResponses: { ...s.stepResponses, [id]: response },
        })),
      setToken: (token) =>
        set({ token, tokenSetAt: Date.now(), tokenExpired: false }),
      clearToken: () =>
        set({ token: null, tokenSetAt: null, tokenExpired: false }),
    }),
    {
      name: "ct-auth",
      version: 4,
      partialize: (state) => ({
        baseUrl: state.baseUrl,
        authType: state.authType,
        flows: state.flows,
        fingerprint: state.fingerprint,
        token: state.token,
        tokenSetAt: state.tokenSetAt,
      }),
      migrate: (persisted, version) => {
        type Persisted = Pick<
          AuthState,
          | "baseUrl"
          | "authType"
          | "flows"
          | "fingerprint"
          | "token"
          | "tokenSetAt"
        >;
        if (version >= 4) return persisted as Persisted;

        const state = (persisted ?? {}) as {
          siwe?: {
            steps?: AuthStep[];
            headers?: Record<string, string>;
            tokenPath?: string;
            // pre-v3 fields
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
          fingerprint?: string;
        };

        // SIWE: v3 already had steps; older versions get rebuilt.
        let siwe = defaultSiwe();
        const old = state.siwe;
        if (old?.steps) {
          siwe = {
            steps: old.steps,
            headers: old.headers ?? siwe.headers,
            tokenPath: old.tokenPath ?? siwe.tokenPath,
          };
        } else if (old) {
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

        // Credentials: single login call becomes a one-step chain.
        const credentials = defaultCredentials();
        if (state.credentials?.path) {
          credentials.steps[0].path = state.credentials.path;
        }
        if (state.credentials?.fields) {
          credentials.steps[0].body = state.credentials.fields;
        }
        if (state.credentials?.tokenPath) {
          credentials.tokenPath = state.credentials.tokenPath;
        }

        return {
          ...(persisted as object),
          flows: { siwe, credentials },
          fingerprint: state.fingerprint ?? crypto.randomUUID(),
        } as Persisted;
      },
    }
  )
);
