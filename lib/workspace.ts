import { z } from "zod";
import { Abi as AbiSchema } from "abitype/zod";
import { isAddress, type Abi } from "viem";
import { SUPPORTED_CHAIN_IDS, type SupportedChainId } from "@/lib/chains";
import { useContractsStore } from "@/lib/stores/contracts-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useSettingsStore } from "@/lib/stores/settings-store";

const chainIdSchema = z
  .number()
  .refine((id): id is SupportedChainId =>
    SUPPORTED_CHAIN_IDS.includes(id as SupportedChainId)
  );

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
      method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
      url: z.string(),
      body: z.string(),
    })
  ),
  auth: z.object({
    baseUrl: z.string(),
    authType: z.enum(["siwe", "credentials"]),
    siwe: z.object({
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
    }),
    credentials: z.object({
      path: z.string(),
      fields: z.record(z.string(), z.string()),
      tokenPath: z.string(),
    }),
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
      baseUrl: auth.baseUrl,
      authType: auth.authType,
      siwe: auth.siwe,
      credentials: auth.credentials,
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
  const authStore = useAuthStore.getState();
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

  if (mode === "replace" || workspace.auth.baseUrl) {
    authStore.setBaseUrl(workspace.auth.baseUrl);
    authStore.setAuthType(workspace.auth.authType);
    authStore.setSiwe(workspace.auth.siwe);
    authStore.setCredentials(workspace.auth.credentials);
  }
  if (workspace.settings.rpcUrls) {
    settingsStore.setRpcUrls(
      workspace.settings.rpcUrls as Partial<Record<SupportedChainId, string>>
    );
  }
}
