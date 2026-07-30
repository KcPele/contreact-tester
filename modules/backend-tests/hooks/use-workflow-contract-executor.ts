"use client";

import { useCallback } from "react";
import { useAccount, useConfig } from "wagmi";
import { switchChain, writeContract } from "wagmi/actions";
import { CHAINS, type SupportedChainId } from "@/lib/chains";
import { useContractRpcStore } from "@/lib/stores/contract-rpc-store";
import { useContractsStore } from "@/lib/stores/contracts-store";
import {
  createContractWorkflowExecutor,
  type WorkflowContractTarget,
} from "@/lib/testing/contract-workflow-executor";
import type { WorkflowContractExecutor } from "@/lib/testing/workflow";

/**
 * Supplies the workflow engine with a chain executor built from the saved
 * contracts, so a workflow can mix HTTP and contract steps.
 *
 * Returns `undefined` when the workspace has no contracts on a supported chain:
 * a workflow with no contract steps must not require a wallet.
 */
export function useWorkflowContractExecutor(allowWrites: boolean) {
  const config = useConfig();
  const { address: connectedAccount, chainId: connectedChainId } = useAccount();
  const contracts = useContractsStore((state) => state.contracts);
  const rpcOverrides = useContractRpcStore((state) => state.overrides);

  return useCallback((): WorkflowContractExecutor | undefined => {
    const targets: WorkflowContractTarget[] = contracts
      .filter((contract) => contract.chainId in CHAINS)
      .map((contract) => {
        const rpcUrl = rpcOverrides[contract.id];
        return {
          id: contract.id,
          name: contract.name,
          address: contract.address,
          chainId: contract.chainId,
          abi: contract.abi,
          chain: CHAINS[contract.chainId as SupportedChainId].chain,
          ...(rpcUrl ? { rpcUrl } : {}),
        };
      });
    if (targets.length === 0) return undefined;

    return createContractWorkflowExecutor({
      contracts: targets,
      allowWrites,
      ...(connectedAccount ? { connectedAccount } : {}),
      sendTransaction: async (request) => {
        const target = targets[0];
        if (connectedChainId !== target.chainId) {
          await switchChain(config, { chainId: target.chainId });
        }
        return writeContract(config, request as never);
      },
    });
  }, [contracts, rpcOverrides, allowWrites, connectedAccount, connectedChainId, config]);
}
