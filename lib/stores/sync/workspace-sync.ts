import { useAuthStore } from "@/lib/stores/auth-store";
import { useBindingsStore } from "@/lib/stores/bindings-store";
import { useSettingsStore } from "@/lib/stores/settings-store";
import { usePanelsStore } from "@/lib/stores/panels-store";
import { isLoggedIn } from "./is-logged-in";
import { isApplyingRemote } from "./remote-apply";
import { syncHeaders } from "./client-id";

let initialized = false;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Apply a server workspace payload to the local stores with strict shape
 * validation. Shared by initial hydration and the SSE "workspace:updated"
 * handler so both paths reject malformed blobs the same way.
 */
export function applyWorkspacePayload(ws: Record<string, unknown>) {
  // Apply auth profiles only when the payload has the exact store shape —
  // a malformed blob would otherwise poison profileIdFor everywhere.
  const ap = ws.authProfiles as
    | {
        profiles?: Record<string, unknown>;
        defaultProfileId?: string;
        assignments?: Record<string, string>;
      }
    | null
    | undefined;
  if (
    ap &&
    typeof ap === "object" &&
    !Array.isArray(ap) &&
    ap.profiles &&
    typeof ap.profiles === "object" &&
    !Array.isArray(ap.profiles) &&
    typeof ap.defaultProfileId === "string" &&
    ap.profiles[ap.defaultProfileId]
  ) {
    // Tokens never travel through the persistent workspace — keep whatever
    // token this browser already holds for each profile instead of letting
    // the (token-stripped) server copy null it out.
    const localProfiles = useAuthStore.getState().profiles as Record<
      string,
      { token?: string | null; tokenSetAt?: number | null; tokenExpired?: boolean }
    >;
    const incoming = ap.profiles as Record<string, Record<string, unknown>>;
    const merged: Record<string, unknown> = {};
    for (const [id, profile] of Object.entries(incoming)) {
      const local = localProfiles[id];
      merged[id] = local
        ? {
            ...profile,
            token: local.token ?? null,
            tokenSetAt: local.tokenSetAt ?? null,
            tokenExpired: local.tokenExpired ?? false,
          }
        : profile;
    }
    useAuthStore.setState({
      profiles: merged as never,
      defaultProfileId: ap.defaultProfileId,
      assignments:
        ap.assignments && typeof ap.assignments === "object"
          ? ap.assignments
          : {},
    });
  }
  if (ws.bindings && typeof ws.bindings === "object" && !Array.isArray(ws.bindings)) {
    useBindingsStore.setState({
      bindings: ws.bindings as never,
      arrayCounts:
        ws.arrayCounts && typeof ws.arrayCounts === "object"
          ? (ws.arrayCounts as Record<string, number>)
          : {},
    });
  }
  if (ws.settings && typeof ws.settings === "object") {
    const settings = ws.settings as { multiWallet?: boolean; rpcUrls?: Record<number, string> };
    useSettingsStore.setState({
      multiWallet: settings.multiWallet ?? false,
      rpcUrls: settings.rpcUrls ?? {},
    });
  }
  if (ws.panels && typeof ws.panels === "object" && !Array.isArray(ws.panels)) {
    // Keep zTop above every restored panel so click-to-front keeps working.
    const zTop = Math.max(
      1,
      ...Object.values(ws.panels as Record<string, { z?: number }>).map(
        (p) => p.z ?? 0
      )
    );
    usePanelsStore.setState({ panels: ws.panels as never, zTop });
  }
}

export async function hydrateWorkspace() {
  if (!isLoggedIn()) return;
  try {
    const res = await fetch("/api/workspace");
    if (!res.ok) return;
    const data = await res.json();
    if (!data.ok) return;
    applyWorkspacePayload(data.data);
  } catch {
    // ignore
  }
}

export function initWorkspaceSync() {
  if (initialized) return;
  initialized = true;

  function scheduleSync() {
    // State changes caused by an incoming SSE event must not sync back —
    // that would emit again and loop between clients forever.
    if (isApplyingRemote()) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(syncWorkspace, 2000);
  }

  useAuthStore.subscribe(() => {
    if (isLoggedIn()) scheduleSync();
  });

  useBindingsStore.subscribe(() => {
    if (isLoggedIn()) scheduleSync();
  });

  useSettingsStore.subscribe(() => {
    if (isLoggedIn()) scheduleSync();
  });

  usePanelsStore.subscribe(() => {
    if (isLoggedIn()) scheduleSync();
  });
}

async function syncWorkspace() {
  try {
    const authState = useAuthStore.getState();
    const bindingsState = useBindingsStore.getState();
    const settingsState = useSettingsStore.getState();
    const panelsState = usePanelsStore.getState();

    // Strip live tokens before anything leaves the browser — they are
    // session-mirrored only, never persisted server-side.
    const profilesWithoutTokens = Object.fromEntries(
      Object.entries(
        authState.profiles as Record<string, Record<string, unknown>>
      ).map(([id, profile]) => [
        id,
        { ...profile, token: null, tokenSetAt: null, tokenExpired: false },
      ])
    );

    await fetch("/api/workspace", {
      method: "PATCH",
      headers: syncHeaders(),
      body: JSON.stringify({
        authProfiles: {
          profiles: profilesWithoutTokens,
          defaultProfileId: authState.defaultProfileId,
          assignments: authState.assignments,
        },
        bindings: bindingsState.bindings,
        arrayCounts: bindingsState.arrayCounts,
        settings: {
          multiWallet: settingsState.multiWallet,
          rpcUrls: settingsState.rpcUrls,
        },
        panels: panelsState.panels,
      }),
    });
  } catch {
    // fire-and-forget
  }
}
