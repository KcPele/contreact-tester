import { decodeEventLog, type Log } from "viem";
import type { SavedContract } from "@/components/dashboard/types";

export type DecodedEvent = {
  address: string;
  contractName?: string;
  eventName?: string;
  args?: Record<string, unknown>;
  /** Raw topics for logs no registered ABI could decode. */
  rawTopics?: readonly string[];
};

/**
 * Decode receipt logs using every registered contract ABI — the ABI of the
 * contract whose address matches the log is tried first.
 */
export function decodeReceiptLogs(
  logs: readonly Log[],
  contracts: SavedContract[]
): DecodedEvent[] {
  return logs.map((log) => {
    const ordered = [
      ...contracts.filter(
        (c) => c.address.toLowerCase() === log.address.toLowerCase()
      ),
      ...contracts.filter(
        (c) => c.address.toLowerCase() !== log.address.toLowerCase()
      ),
    ];
    for (const contract of ordered) {
      try {
        const decoded = decodeEventLog({
          abi: contract.abi,
          topics: log.topics,
          data: log.data,
        });
        return {
          address: log.address,
          contractName: contract.name,
          eventName: decoded.eventName,
          args: (decoded.args ?? {}) as Record<string, unknown>,
        };
      } catch {
        // try next ABI
      }
    }
    return { address: log.address, rawTopics: log.topics };
  });
}
