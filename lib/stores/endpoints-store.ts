import { create } from "zustand";
import { persist } from "zustand/middleware";
import { setBodyPath } from "@/lib/json-tree";
import { safeJSONStorage } from "./safe-storage";
import { usePanelsStore } from "./panels-store";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type EndpointConfig = {
  id: string;
  name: string;
  method: HttpMethod;
  /** Absolute URL, or a "/path" resolved against the profile's base URL. */
  url: string;
  /** Raw JSON body text — empty for GET. */
  body: string;
  /** Backend profile this endpoint belongs to (legacy: default profile). */
  backendId?: string;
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
  /**
   * Add/edit form panel state. Lives here (not in component state) so the
   * panel survives the backend panel docking/floating remounts.
   */
  formOpen: boolean;
  editingId: string | null;
  /** Profile new endpoints are created under. */
  formBackendId: string | null;
  openForm: (options?: { editingId?: string; backendId?: string }) => void;
  closeForm: () => void;
  addEndpoint: (config: Omit<EndpointConfig, "id">) => string;
  updateEndpoint: (id: string, config: Omit<EndpointConfig, "id">) => void;
  removeEndpoint: (id: string) => void;
  setResponse: (id: string, response: EndpointResponse) => void;
  /** Set one leaf of the JSON body (lossless — big numbers keep digits). */
  setBodyValue: (id: string, jsonPath: string, raw: string) => void;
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
      formOpen: false,
      editingId: null,
      formBackendId: null,
      openForm: (options) => {
        set({
          formOpen: true,
          editingId: options?.editingId ?? null,
          formBackendId: options?.backendId ?? null,
        });
        // The form renders as a regular floating panel so it layers and
        // click-to-fronts like every other panel.
        usePanelsStore.getState().openPanel("endpoint-form", {
          kind: "endpoint-form",
          w: 480,
          h: 560,
        });
      },
      closeForm: () => {
        set({ formOpen: false, editingId: null, formBackendId: null });
        usePanelsStore.getState().closePanel("endpoint-form");
      },
      setBodyValue: (id, jsonPath, raw) =>
        set((s) => ({
          endpoints: s.endpoints.map((e) => {
            if (e.id !== id) return e;
            try {
              return { ...e, body: setBodyPath(e.body, jsonPath, raw) };
            } catch {
              return e;
            }
          }),
        })),
    }),
    {
      name: "ct-endpoints",
      storage: safeJSONStorage(),
      partialize: (state) => ({ endpoints: state.endpoints }),
    }
  )
);
