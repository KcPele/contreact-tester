"use client";

import { useCallback } from "react";
import { useContractTestsStore } from "@/lib/stores/contract-tests-store";
import type { ContractExecutionMode } from "@/lib/testing/contract-types";
import type { SavedContract } from "@/modules/dashboard/types";
import type { FunctionMeta } from "../types";
import { VALUE_FIELD_PATH } from "../types";
import { buildCaseInputs } from "../utils/case-draft";
import type { InputState } from "./use-input-state";

export type SaveAsTestInput = {
  name: string;
  mode: ContractExecutionMode;
};

/**
 * Capture a function card's current inputs as a stored contract test case.
 * Write-mode cases default to simulation — the safe execution default.
 */
export function useSaveAsTest(
  contract: SavedContract,
  meta: FunctionMeta,
  state: InputState
) {
  const addTestCase = useContractTestsStore((s) => s.addTestCase);

  return useCallback(
    ({ name, mode }: SaveAsTestInput) => {
      const { inputs, arrayCounts } = buildCaseInputs(
        state.descriptors,
        state.getValue,
        state.getCount
      );
      const nativeAmount = meta.payable
        ? state.getValue(VALUE_FIELD_PATH).trim()
        : "";
      return addTestCase({
        contractId: contract.id,
        name,
        enabled: true,
        functionSignature: meta.signature,
        inputs,
        arrayCounts,
        mode,
        caller:
          mode === "read"
            ? { kind: "anonymous" }
            : { kind: "connected-wallet" },
        ...(nativeAmount !== "" ? { value: nativeAmount } : {}),
        blockTag: "latest",
        assertions: [],
        source: "manual",
      });
    },
    [addTestCase, contract.id, meta, state]
  );
}
