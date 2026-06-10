"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useAccount, useConfig } from "wagmi";
import {
  simulateContract,
  switchChain,
  waitForTransactionReceipt,
  writeContract,
} from "wagmi/actions";
import type { Abi } from "viem";
import { useModal } from "connectkit";
import type { SupportedChainId } from "@/lib/chains";
import type { FunctionMeta, WriteStatus } from "../types";
import { formatCallError } from "../utils/format-result";

type WriteOutcome = {
  hash?: `0x${string}`;
  receiptStatus?: "success" | "reverted";
  error?: string;
};

export function useWriteCall(
  address: `0x${string}`,
  abi: Abi,
  chainId: SupportedChainId,
  meta: FunctionMeta
) {
  const config = useConfig();
  const { isConnected, chainId: connectedChainId } = useAccount();
  const { setOpen } = useModal();
  const [status, setStatus] = useState<WriteStatus>("idle");
  const [outcome, setOutcome] = useState<WriteOutcome>({});

  async function write(args: unknown[], value: bigint) {
    if (!isConnected) {
      setOpen(true);
      return;
    }
    setOutcome({});
    try {
      if (connectedChainId !== chainId) {
        setStatus("switching");
        await switchChain(config, { chainId });
      }

      setStatus("simulating");
      const { request } = await simulateContract(config, {
        address,
        abi,
        functionName: meta.fn.name,
        args,
        chainId,
        ...(meta.payable && value > 0n ? { value } : {}),
      });

      setStatus("signing");
      const hash = await writeContract(config, request);
      setOutcome({ hash });

      setStatus("confirming");
      const receipt = await waitForTransactionReceipt(config, {
        hash,
        chainId,
      });

      setOutcome({ hash, receiptStatus: receipt.status });
      setStatus(receipt.status === "success" ? "success" : "error");
      if (receipt.status === "success") {
        toast.success(`${meta.fn.name} confirmed`);
      } else {
        toast.error(`${meta.fn.name} reverted on-chain`);
      }
    } catch (error) {
      const message = formatCallError(error);
      setOutcome((prev) => ({ ...prev, error: message }));
      setStatus("error");
      toast.error(message);
    }
  }

  function reset() {
    setStatus("idle");
    setOutcome({});
  }

  return { write, status, outcome, reset, isConnected };
}
