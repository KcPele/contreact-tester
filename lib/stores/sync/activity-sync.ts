import { useActivityStore, type ActivityEntry } from "@/lib/stores/activity-store";
import { isLoggedIn } from "./is-logged-in";
import { isApplyingRemote } from "./remote-apply";
import { syncHeaders } from "./client-id";

let initialized = false;

export async function hydrateActivity() {
  if (!isLoggedIn()) return;
  try {
    const res = await fetch("/api/activity");
    if (!res.ok) return;
    const data = await res.json();
    if (data.ok && Array.isArray(data.data)) {
      useActivityStore.setState({ entries: data.data as ActivityEntry[] });
    }
  } catch {
    // ignore
  }
}

export function initActivitySync() {
  if (initialized) return;
  initialized = true;

  useActivityStore.subscribe((state, prev) => {
    if (!isLoggedIn()) return;
    if (state.entries.length <= prev.entries.length) return;
    // Entries arriving via SSE are already in the server log — re-POSTing
    // them would duplicate rows and ping-pong between clients.
    if (isApplyingRemote()) return;

    const entry = state.entries[0];
    if (entry) {
      fetch("/api/activity", {
        method: "POST",
        headers: syncHeaders(),
        body: JSON.stringify({
          kind: entry.kind,
          label: entry.label,
          detail: entry.detail,
          ok: entry.ok,
          durationMs: entry.durationMs,
        }),
      }).catch(() => {});
    }
  });
}
