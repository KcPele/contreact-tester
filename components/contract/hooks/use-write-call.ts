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
import {
  resultKey,
  useContractResultsStore,
} from "@/lib/stores/contract-results-store";
import { useContractsStore } from "@/lib/stores/contracts-store";
import { applySource } from "@/lib/bindings/sources";
import { logActivity } from "@/lib/stores/activity-store";
import { decodeReceiptLogs, type DecodedEvent } from "@/lib/debug/decode-logs";
import type { FunctionMeta, WriteStatus } from "../types";
import { formatCallError } from "../utils/format-result";

type WriteOutcome = {
  hash?: `0x${string}`;
  receiptStatus?: "success" | "reverted";
  events?: DecodedEvent[];
  error?: string;
};

export function useWriteCall(
  contractId: string,
  address: `0x${string}`,
  abi: Abi,
  chainId: SupportedChainId,
  meta: FunctionMeta
) {
  const config = useConfig();
  const { isConnected, chainId: connectedChainId } = useAccount();
  const { setOpen } = useModal();
  const setResult = useContractResultsStore((s) => s.setResult);
  const markWriteConfirmed = useContractResultsStore(
    (s) => s.markWriteConfirmed
  );
  const [status, setStatus] = useState<WriteStatus>("idle");
  const [outcome, setOutcome] = useState<WriteOutcome>({});

  async function write(args: unknown[], value: bigint) {
    if (!isConnected) {
      setOpen(true);
      return;
    }
    setOutcome({});
    const started = performance.now();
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

      const events = decodeReceiptLogs(
        receipt.logs,
        useContractsStore.getState().contracts
      );
      setOutcome({ hash, receiptStatus: receipt.status, events });
      setStatus(receipt.status === "success" ? "success" : "error");

      const key = resultKey(contractId, meta.signature);
      // Stored shape must match what WriteResult renders so bindings to
      // event values re-resolve correctly on later writes.
      setResult(key, {
        hash,
        status: receipt.status,
        events: events
          .filter((e) => e.eventName)
          .map((e) => ({
            event: e.eventName,
            contract: e.contractName,
            ...e.args,
          })),
      });
      markWriteConfirmed(contractId);
      applySource("contract", key);
      logActivity({
        kind: "write",
        label: meta.signature,
        detail: { hash, status: receipt.status, events },
        ok: receipt.status === "success",
        durationMs: Math.round(performance.now() - started),
      });

      if (receipt.status === "success") {
        toast.success(`${meta.fn.name} confirmed`);
      } else {
        toast.error(`${meta.fn.name} reverted on-chain`);
      }
    } catch (error) {
      const message = formatCallError(error);
      setOutcome((prev) => ({ ...prev, error: message }));
      setStatus("error");
      logActivity({
        kind: "write",
        label: meta.signature,
        detail: message,
        ok: false,
        durationMs: Math.round(performance.now() - started),
      });
      toast.error(message);
    }
  }

  function reset() {
    setStatus("idle");
    setOutcome({});
  }

  return { write, status, outcome, reset, isConnected };
}
