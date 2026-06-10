"use client";

import { useMemo } from "react";
import { toFunctionSignature, type Abi, type AbiFunction } from "viem";
import type { FunctionMeta } from "../types";

export function useContractFns(abi: Abi) {
  return useMemo(() => {
    const fns = abi.filter(
      (item): item is AbiFunction => item.type === "function"
    );
    const metas: FunctionMeta[] = fns.map((fn) => {
      const isRead =
        fn.stateMutability === "view" || fn.stateMutability === "pure";
      return {
        fn,
        signature: toFunctionSignature(fn),
        kind: isRead ? "read" : "write",
        autoRead: isRead && fn.inputs.length === 0,
        payable: fn.stateMutability === "payable",
      };
    });
    return {
      reads: metas.filter((m) => m.kind === "read" && !m.autoRead),
      autoReads: metas.filter((m) => m.autoRead),
      writes: metas.filter((m) => m.kind === "write"),
    };
  }, [abi]);
}
