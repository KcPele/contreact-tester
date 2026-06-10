import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AuthType = "siwe" | "credentials";

export type SiweConfig = {
  initiatePath: string;
  completePath: string;
  appName: string;
};

export type CredentialsConfig = {
  path: string;
  /** Request body as editable key/value pairs, e.g. { email, password }. */
  fields: Record<string, string>;
  /** Dot path to the token inside the login response. */
  tokenPath: string;
};

type AuthState = {
  baseUrl: string;
  authType: AuthType;
  siwe: SiweConfig;
  credentials: CredentialsConfig;
  token: string | null;
  tokenSetAt: number | null;
  setBaseUrl: (url: string) => void;
  setAuthType: (type: AuthType) => void;
  setSiwe: (config: Partial<SiweConfig>) => void;
  setCredentials: (config: Partial<CredentialsConfig>) => void;
  setToken: (token: string) => void;
  clearToken: () => void;
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      baseUrl: "",
      authType: "siwe",
      siwe: {
        initiatePath: "/auth/initiate",
        completePath: "/auth/complete",
        appName: "contract-tester",
      },
      credentials: {
        path: "/auth/login",
        fields: { email: "", password: "" },
        tokenPath: "data.token",
      },
      token: null,
      tokenSetAt: null,
      setBaseUrl: (baseUrl) => set({ baseUrl: baseUrl.trim() }),
      setAuthType: (authType) => set({ authType }),
      setSiwe: (config) => set((s) => ({ siwe: { ...s.siwe, ...config } })),
      setCredentials: (config) =>
        set((s) => ({ credentials: { ...s.credentials, ...config } })),
      setToken: (token) => set({ token, tokenSetAt: Date.now() }),
      clearToken: () => set({ token: null, tokenSetAt: null }),
    }),
    { name: "ct-auth" }
  )
);
