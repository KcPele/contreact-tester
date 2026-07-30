"use client";

import { useCallback, useRef, useState } from "react";
import { useAccount, useConfig } from "wagmi";
import { switchChain, writeContract } from "wagmi/actions";
import { CHAINS } from "@/lib/chains";
import { useContractRpcStore } from "@/lib/stores/contract-rpc-store";
import { runContractTestCases } from "@/lib/testing/contract-runner";
import type { ContractInvariant, ContractTestCase } from "@/lib/testing/contract-types";
import type { ApiTestRun } from "@/lib/testing/types";
import type { SavedContract } from "@/modules/dashboard/types";

export type ContractRunRequest = {
  testCases: ContractTestCase[];
  /** Per-run opt-in for real transactions. */
  allowWrites: boolean;
  /** Checked after every executed step; a break fails that step. */
  invariants?: ContractInvariant[];
};

/**
 * Orchestrates a contract test run for the UI: resolves the chain and RPC
 * target, wires the connected wallet as the transaction sender (only ever
 * handed to the runner when writes are opted in), and holds the latest run.
 */
export function useContractTestRun(contract: SavedContract) {
  const config = useConfig();
  const { address: connectedAccount, chainId: connectedChainId } = useAccount();
  const rpcUrl = useContractRpcStore((s) => s.overrides[contract.id]);
  const [running, setRunning] = useState(false);
  const [latest, setLatest] = useState<ApiTestRun | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const execute = useCallback(
    async ({ testCases, allowWrites, invariants }: ContractRunRequest) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setRunning(true);
      try {
        const run = await runContractTestCases(
          {
            contract: {
              id: contract.id,
              name: contract.name,
              address: contract.address,
              chainId: contract.chainId,
              abi: contract.abi,
            },
            chain: CHAINS[contract.chainId].chain,
            testCases,
            allowWrites,
            ...(invariants && invariants.length > 0 ? { invariants } : {}),
            ...(rpcUrl ? { rpcUrl } : {}),
            ...(connectedAccount ? { connectedAccount } : {}),
            sendTransaction: async (request) => {
              if (connectedChainId !== contract.chainId) {
                await switchChain(config, { chainId: contract.chainId });
              }
              return writeContract(config, request as never);
            },
            stopOnFailure: false,
            trigger: "manual",
          },
          undefined,
          { signal: controller.signal }
        );
        setLatest(run);
        return run;
      } finally {
        setRunning(false);
      }
    },
    [config, connectedAccount, connectedChainId, contract, rpcUrl]
  );

  const cancel = useCallback(() => abortRef.current?.abort(), []);

  return { execute, cancel, running, latest };
}
