import { create } from "zustand";
import { persist } from "zustand/middleware";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type EndpointConfig = {
  id: string;
  name: string;
  method: HttpMethod;
  /** Absolute URL, or a "/path" resolved against the auth base URL. */
  url: string;
  /** Raw JSON body text — empty for GET. */
  body: string;
};

export type EndpointResponse = {
  ok: boolean;
  status: number;
  data: unknown;
  at: number;
};

type EndpointsState = {
  endpoints: EndpointConfig[];
  /** Live responses from this session — not persisted. */
  responses: Record<string, EndpointResponse>;
  addEndpoint: (config: Omit<EndpointConfig, "id">) => string;
  updateEndpoint: (id: string, config: Omit<EndpointConfig, "id">) => void;
  removeEndpoint: (id: string) => void;
  setResponse: (id: string, response: EndpointResponse) => void;
};

export const useEndpointsStore = create<EndpointsState>()(
  persist(
    (set) => ({
      endpoints: [],
      responses: {},
      addEndpoint: (config) => {
        const id = crypto.randomUUID();
        set((s) => ({ endpoints: [...s.endpoints, { ...config, id }] }));
        return id;
      },
      updateEndpoint: (id, config) =>
        set((s) => ({
          endpoints: s.endpoints.map((e) =>
            e.id === id ? { ...config, id } : e
          ),
        })),
      removeEndpoint: (id) =>
        set((s) => ({
          endpoints: s.endpoints.filter((e) => e.id !== id),
        })),
      setResponse: (id, response) =>
        set((s) => ({ responses: { ...s.responses, [id]: response } })),
    }),
    {
      name: "ct-endpoints",
      partialize: (state) => ({ endpoints: state.endpoints }),
    }
  )
);
