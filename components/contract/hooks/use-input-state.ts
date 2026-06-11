"use client";

import { useCallback, useMemo, useState } from "react";
import { useBindingsStore } from "@/lib/stores/bindings-store";
import type { FieldDescriptor, FunctionMeta } from "../types";
import { inputKey, VALUE_FIELD_PATH } from "../types";
import {
  buildFields,
  collectLeaves,
  validateLeaf,
  validateNativeAmount,
} from "../utils/abi-form";
import { coerceArgs, coerceNativeAmount } from "../utils/coerce";

/**
 * Form state for one contract function: values, per-leaf validation,
 * array row counts, and coercion into viem args.
 */
export function useInputState(contractId: string, meta: FunctionMeta) {
  const { signature } = meta;
  const values = useBindingsStore((s) => s.values);
  const arrayCounts = useBindingsStore((s) => s.arrayCounts);
  const setStoreValue = useBindingsStore((s) => s.setValue);
  const setStoreArrayCount = useBindingsStore((s) => s.setArrayCount);
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const descriptors = useMemo(() => buildFields(meta.fn), [meta.fn]);

  const keyFor = useCallback(
    (path: string) => inputKey(contractId, signature, path),
    [contractId, signature]
  );

  const getValue = useCallback(
    (path: string) => values[keyFor(path)] ?? "",
    [values, keyFor]
  );

  const setValue = useCallback(
    (path: string, value: string) => setStoreValue(keyFor(path), value),
    [setStoreValue, keyFor]
  );

  const getCount = useCallback(
    (path: string) => arrayCounts[keyFor(path)] ?? 1,
    [arrayCounts, keyFor]
  );

  const setCount = useCallback(
    (path: string, count: number) =>
      setStoreArrayCount(keyFor(path), Math.max(1, count)),
    [setStoreArrayCount, keyFor]
  );

  const markTouched = useCallback(
    (path: string) => setTouched((t) => ({ ...t, [path]: true })),
    []
  );

  const leaves = useMemo(
    () => collectLeaves(descriptors, getCount),
    [descriptors, getCount]
  );

  const errorFor = useCallback(
    (descriptor: FieldDescriptor) => validateLeaf(descriptor, getValue(descriptor.path)),
    [getValue]
  );

  const nativeAmountError = meta.payable
    ? validateNativeAmount(getValue(VALUE_FIELD_PATH))
    : null;

  const allValid =
    leaves.every((leaf) => errorFor(leaf) === null) &&
    nativeAmountError === null;

  const buildArgs = useCallback(
    () => coerceArgs(descriptors, getValue, getCount),
    [descriptors, getValue, getCount]
  );

  const buildNativeValue = useCallback(
    () => coerceNativeAmount(getValue(VALUE_FIELD_PATH)),
    [getValue]
  );

  return {
    descriptors,
    /** `${contractId}:${signature}` — prefix for building leaf keys. */
    keyPrefix: `${contractId}:${signature}`,
    keyFor,
    getValue,
    setValue,
    getCount,
    setCount,
    touched,
    markTouched,
    errorFor,
    nativeAmountError,
    allValid,
    buildArgs,
    buildNativeValue,
  };
}

export type InputState = ReturnType<typeof useInputState>;
