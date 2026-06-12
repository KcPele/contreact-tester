import { useContractsStore } from "@/lib/stores/contracts-store";
import { isLoggedIn } from "./is-logged-in";
import { isApplyingRemote } from "./remote-apply";
import { syncHeaders } from "./client-id";
import type { SavedContract } from "@/components/dashboard/types";

let initialized = false;
let syncing = false;

export async function hydrateContracts() {
  if (!isLoggedIn()) return;
  try {
    const res = await fetch("/api/contracts");
    if (!res.ok) return;
    const data = await res.json();
    if (data.ok && Array.isArray(data.data)) {
      useContractsStore.setState({ contracts: data.data as SavedContract[] });
    }
  } catch {
    // ignore — keep local state
  }
}

export function initContractsSync() {
  if (initialized) return;
  initialized = true;

  let lastSnapshot = JSON.stringify(useContractsStore.getState().contracts);

  useContractsStore.subscribe((state) => {
    if (!isLoggedIn()) return;
    const snapshot = JSON.stringify(state.contracts);
    if (snapshot === lastSnapshot) return;
    lastSnapshot = snapshot;
    // Changes applied from an incoming SSE event are already on the server.
    if (isApplyingRemote()) return;
    syncContractsToServer(state.contracts);
  });
}

/**
 * Mirror local state to the server: upsert new/changed rows (the client id
 * is preserved so bindings stay valid), delete rows removed locally.
 */
async function syncContractsToServer(contracts: SavedContract[]) {
  if (syncing) return;
  syncing = true;
  try {
    const res = await fetch("/api/contracts");
    if (!res.ok) return;
    const data = await res.json();
    if (!data.ok) return;

    const serverById = new Map(
      (data.data as SavedContract[]).map((c) => [c.id, c])
    );
    const localIds = new Set(contracts.map((c) => c.id));

    for (const contract of contracts) {
      const server = serverById.get(contract.id);
      const changed =
        !server ||
        server.name !== contract.name ||
        server.address !== contract.address ||
        server.chainId !== contract.chainId ||
        JSON.stringify(server.abi) !== JSON.stringify(contract.abi);
      if (changed) {
        await fetch("/api/contracts", {
          method: "POST",
          headers: syncHeaders(),
          body: JSON.stringify({
            id: contract.id,
            name: contract.name,
            address: contract.address,
            chainId: contract.chainId,
            abi: contract.abi,
          }),
        });
      }
    }

    for (const id of serverById.keys()) {
      if (!localIds.has(id)) {
        await fetch(`/api/contracts/${id}`, {
          method: "DELETE",
          headers: syncHeaders(),
        });
      }
    }
  } catch {
    // fire-and-forget
  } finally {
    syncing = false;
  }
}
