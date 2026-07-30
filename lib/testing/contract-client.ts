import { createPublicClient, http, type Chain, type PublicClient } from "viem";

export const CONTRACT_CALL_TIMEOUT_MS = 20_000;

/**
 * The viem client for contract test execution. An explicit RPC URL wins;
 * otherwise the chain's default public RPC is used. Works in the browser
 * and in Node, so the same executor can serve the UI and a future CLI.
 */
export function createContractPublicClient(
  chain: Chain,
  options: { rpcUrl?: string; signal?: AbortSignal } = {}
): PublicClient {
  return createPublicClient({
    chain,
    transport: http(options.rpcUrl, {
      timeout: CONTRACT_CALL_TIMEOUT_MS,
      ...(options.signal ? { fetchOptions: { signal: options.signal } } : {}),
    }),
  });
}

/** Host-only provenance for evidence — an RPC URL may carry an API key. */
export function rpcHost(rpcUrl: string | undefined, chain: Chain): string {
  const url = rpcUrl ?? chain.rpcUrls.default.http[0];
  try {
    return new URL(url).host;
  } catch {
    return "unknown";
  }
}
