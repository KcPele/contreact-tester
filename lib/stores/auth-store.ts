import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AuthType = "siwe" | "credentials";

/**
 * One call in the wallet-auth chain. Body/header values support placeholders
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
  /** After this step, sign the message found at messagePath. */
  sign: boolean;
  messagePath: string;
};

export type SiweConfig = {
  steps: AuthStep[];
  /** Extra headers sent on every step (e.g. x-api-fingerprint). */
  headers: Record<string, string>;
  /** Dot path to the token in the LAST step's response. */
  tokenPath: string;
};

export type CredentialsConfig = {
  path: string;
  fields: Record<string, string>;
  tokenPath: string;
};

function defaultSiwe(): SiweConfig {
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

type AuthState = {
  baseUrl: string;
  authType: AuthType;
  siwe: SiweConfig;
  credentials: CredentialsConfig;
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
  setSiwe: (config: Partial<SiweConfig>) => void;
  resetSiwe: () => void;
  addStep: () => void;
  removeStep: (id: string) => void;
  updateStep: (id: string, patch: Partial<Omit<AuthStep, "id">>) => void;
  /** Move a step up/down — its saved response moves with it (keyed by id). */
  moveStep: (id: string, direction: -1 | 1) => void;
  setStepResponse: (id: string, response: unknown) => void;
  setCredentials: (config: Partial<CredentialsConfig>) => void;
  setToken: (token: string) => void;
  clearToken: () => void;
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      baseUrl: "",
      authType: "siwe",
      siwe: defaultSiwe(),
      credentials: {
        path: "/auth/login",
        fields: { email: "", password: "" },
        tokenPath: "data.token",
      },
      fingerprint:
        typeof crypto !== "undefined" ? crypto.randomUUID() : "ct-device",
      stepResponses: {},
      token: null,
      tokenSetAt: null,
      tokenExpired: false,
      markExpired: () => set({ tokenExpired: true }),
      setBaseUrl: (baseUrl) => set({ baseUrl: baseUrl.trim() }),
      setAuthType: (authType) => set({ authType }),
      setSiwe: (config) => set((s) => ({ siwe: { ...s.siwe, ...config } })),
      resetSiwe: () => set({ siwe: defaultSiwe(), stepResponses: {} }),
      addStep: () =>
        set((s) => ({
          siwe: {
            ...s.siwe,
            steps: [
              ...s.siwe.steps,
              {
                id: crypto.randomUUID(),
                name: `Step ${s.siwe.steps.length + 1}`,
                path: "/",
                body: {},
                sign: false,
                messagePath: "",
              },
            ],
          },
        })),
      removeStep: (id) =>
        set((s) => ({
          siwe: {
            ...s.siwe,
            steps: s.siwe.steps.filter((step) => step.id !== id),
          },
        })),
      updateStep: (id, patch) =>
        set((s) => ({
          siwe: {
            ...s.siwe,
            steps: s.siwe.steps.map((step) =>
              step.id === id ? { ...step, ...patch } : step
            ),
          },
        })),
      moveStep: (id, direction) =>
        set((s) => {
          const steps = [...s.siwe.steps];
          const index = steps.findIndex((step) => step.id === id);
          const target = index + direction;
          if (index === -1 || target < 0 || target >= steps.length) return s;
          [steps[index], steps[target]] = [steps[target], steps[index]];
          return { siwe: { ...s.siwe, steps } };
        }),
      setStepResponse: (id, response) =>
        set((s) => ({
          stepResponses: { ...s.stepResponses, [id]: response },
        })),
      setCredentials: (config) =>
        set((s) => ({ credentials: { ...s.credentials, ...config } })),
      setToken: (token) =>
        set({ token, tokenSetAt: Date.now(), tokenExpired: false }),
      clearToken: () =>
        set({ token: null, tokenSetAt: null, tokenExpired: false }),
    }),
    {
      name: "ct-auth",
      version: 3,
      partialize: (state) => ({
        baseUrl: state.baseUrl,
        authType: state.authType,
        siwe: state.siwe,
        credentials: state.credentials,
        fingerprint: state.fingerprint,
        token: state.token,
        tokenSetAt: state.tokenSetAt,
      }),
      // Older versions had fixed initiate/complete shapes — rebuild as steps,
      // preserving customized paths/bodies where recognizable.
      migrate: (persisted, version) => {
        type Persisted = Pick<
          AuthState,
          | "baseUrl"
          | "authType"
          | "siwe"
          | "credentials"
          | "fingerprint"
          | "token"
          | "tokenSetAt"
        >;
        if (version >= 3) return persisted as Persisted;
        const state = (persisted ?? {}) as {
          siwe?: {
            initiatePath?: string;
            completePath?: string;
            appName?: string;
            initiateBody?: Record<string, string>;
            completeBody?: Record<string, string>;
            headers?: Record<string, string>;
            messagePath?: string;
            tokenPath?: string;
          };
          fingerprint?: string;
        };
        const old = state.siwe;
        const base = defaultSiwe();
        if (old?.initiatePath && old.initiatePath !== "/auth/initiate") {
          base.steps[0].path = old.initiatePath;
        }
        if (old?.completePath && old.completePath !== "/auth/complete") {
          base.steps[1].path = old.completePath;
        }
        if (old?.initiateBody) base.steps[0].body = old.initiateBody;
        else if (old?.appName && old.appName !== "contract-tester") {
          base.steps[0].body.appName = old.appName;
        }
        if (old?.completeBody) base.steps[1].body = old.completeBody;
        if (old?.headers) base.headers = old.headers;
        if (old?.messagePath) base.steps[0].messagePath = old.messagePath;
        if (old?.tokenPath) base.tokenPath = old.tokenPath;
        return {
          ...state,
          siwe: base,
          fingerprint: state.fingerprint ?? crypto.randomUUID(),
        } as Persisted;
      },
    }
  )
);
