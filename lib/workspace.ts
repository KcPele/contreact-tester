import { z } from "zod";
import { Abi as AbiSchema } from "abitype/zod";
import { isAddress, type Abi } from "viem";
import { SUPPORTED_CHAIN_IDS, type SupportedChainId } from "@/lib/chains";
import { useContractsStore } from "@/lib/stores/contracts-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useSettingsStore } from "@/lib/stores/settings-store";
import {
  endpointExtrasSchema,
  httpMethodSchema,
} from "@/lib/endpoints/validation";

const chainIdSchema = z
  .number()
  .refine((id): id is SupportedChainId =>
    SUPPORTED_CHAIN_IDS.includes(id as SupportedChainId)
  );

const authChainSchema = z.object({
  steps: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      path: z.string(),
      body: z.record(z.string(), z.string()),
      sign: z.boolean(),
      messagePath: z.string(),
    })
  ),
  headers: z.record(z.string(), z.string()),
  tokenPath: z.string(),
});

const workspaceSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string(),
  contracts: z.array(
    z.object({
      id: z.string(),
      name: z.string().min(1),
      address: z.string().refine(isAddress),
      chainId: chainIdSchema,
      abi: AbiSchema,
      createdAt: z.number(),
    })
  ),
  endpoints: z.array(
    z.object({
      id: z.string(),
      name: z.string().min(1),
      method: httpMethodSchema,
      url: z.string(),
      body: z.string(),
      backendId: z.string().optional(),
    }).and(endpointExtrasSchema)
  ),
  auth: z.object({
    // Tokens are deliberately excluded from profiles on export.
    profiles: z.record(
      z.string(),
      z.object({
        id: z.string(),
        name: z.string(),
        baseUrl: z.string(),
        authType: z.enum(["siwe", "credentials"]),
        flows: z.object({
          siwe: authChainSchema,
          credentials: authChainSchema,
        }),
      })
    ),
    defaultProfileId: z.string(),
    assignments: z.record(z.string(), z.string()),
  }),
  settings: z.object({
    rpcUrls: z.record(z.string(), z.string()).optional(),
    multiWallet: z.boolean().optional(),
  }),
});

export type Workspace = z.infer<typeof workspaceSchema>;

/** Snapshot everything shareable — the auth token is deliberately excluded. */
export function exportWorkspace(): Workspace {
  const { contracts } = useContractsStore.getState();
  const { endpoints } = useEndpointsStore.getState();
  const auth = useAuthStore.getState();
  const settings = useSettingsStore.getState();
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    contracts,
    endpoints,
    auth: {
      profiles: Object.fromEntries(
        Object.values(auth.profiles).map((p) => [
          p.id,
          {
            id: p.id,
            name: p.name,
            baseUrl: p.baseUrl,
            authType: p.authType,
            flows: p.flows,
          },
        ])
      ),
      defaultProfileId: auth.defaultProfileId,
      assignments: auth.assignments,
    },
    settings: {
      rpcUrls: settings.rpcUrls,
      multiWallet: settings.multiWallet,
    },
  };
}

export function downloadWorkspace(): void {
  const blob = new Blob([JSON.stringify(exportWorkspace(), null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `contract-tester-workspace-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export type ParsedWorkspace =
  | { ok: true; workspace: Workspace }
  | { ok: false; error: string };

export function parseWorkspace(text: string): ParsedWorkspace {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "Not a valid JSON file." };
  }
  const result = workspaceSchema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    return {
      ok: false,
      error: `Invalid workspace file: ${issue?.path.join(".")} — ${issue?.message}`,
    };
  }
  return { ok: true, workspace: result.data };
}

/**
 * Apply an imported workspace.
 * - merge: upsert contracts by address+chain and endpoints by name; auth and
 *   settings only overwrite when the file has non-empty values.
 * - replace: overwrite all four stores (token still untouched).
 */
export function importWorkspace(
  workspace: Workspace,
  mode: "merge" | "replace"
): void {
  const contractsStore = useContractsStore.getState();
  const endpointsStore = useEndpointsStore.getState();
  const settingsStore = useSettingsStore.getState();

  const incomingContracts = workspace.contracts.map((c) => ({
    ...c,
    address: c.address as `0x${string}`,
    chainId: c.chainId as SupportedChainId,
    abi: c.abi as Abi,
  }));

  if (mode === "replace") {
    useContractsStore.setState({ contracts: incomingContracts });
    useEndpointsStore.setState({ endpoints: workspace.endpoints });
  } else {
    const merged = [...contractsStore.contracts];
    for (const incoming of incomingContracts) {
      const i = merged.findIndex(
        (c) =>
          c.address.toLowerCase() === incoming.address.toLowerCase() &&
          c.chainId === incoming.chainId
      );
      if (i === -1) merged.push(incoming);
      else merged[i] = { ...incoming, id: merged[i].id };
    }
    useContractsStore.setState({ contracts: merged });

    const mergedEndpoints = [...endpointsStore.endpoints];
    for (const incoming of workspace.endpoints) {
      const i = mergedEndpoints.findIndex((e) => e.name === incoming.name);
      if (i === -1) mergedEndpoints.push(incoming);
      else mergedEndpoints[i] = { ...incoming, id: mergedEndpoints[i].id };
    }
    useEndpointsStore.setState({ endpoints: mergedEndpoints });
  }

  {
    // Merge profiles by id (replace overwrites everything); imported
    // profiles arrive without tokens.
    const current = useAuthStore.getState();
    const imported = Object.fromEntries(
      Object.values(workspace.auth.profiles).map((p) => [
        p.id,
        {
          ...p,
          token: current.profiles[p.id]?.token ?? null,
          tokenSetAt: current.profiles[p.id]?.tokenSetAt ?? null,
          tokenExpired: false,
        },
      ])
    );
    useAuthStore.setState({
      profiles:
        mode === "replace" ? imported : { ...current.profiles, ...imported },
      defaultProfileId:
        mode === "replace"
          ? workspace.auth.defaultProfileId
          : current.defaultProfileId,
      assignments: {
        ...(mode === "replace" ? {} : current.assignments),
        ...workspace.auth.assignments,
      },
    });
  }
  if (workspace.settings.rpcUrls) {
    settingsStore.setRpcUrls(
      workspace.settings.rpcUrls as Partial<Record<SupportedChainId, string>>
    );
  }
}
