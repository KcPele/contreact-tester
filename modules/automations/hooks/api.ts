/** Small fetch wrapper for the `{ ok, data | error }` API envelope. */
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { ...(init?.body ? { "content-type": "application/json" } : {}), ...init?.headers },
  });
  const body = (await response.json().catch(() => null)) as { ok: boolean; data?: T; error?: string } | null;
  if (!response.ok || !body?.ok) throw new Error(body?.error ?? `Request failed (${response.status})`);
  return body.data as T;
}
