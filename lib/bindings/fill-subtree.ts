import type { FieldDescriptor } from "@/components/contract/types";
import { buildField } from "@/components/contract/utils/abi-form";
import { useBindingsStore } from "@/lib/stores/bindings-store";
import { stringifyBoundValue } from "./sources";

/**
 * Fill an entire descriptor subtree (array/tuple) from a dropped JSON value:
 * sets array row counts and every matching leaf value.
 *
 * keyPrefix = `${contractId}:${signature}` — leaf keys are `${keyPrefix}:${path}`.
 */
export function fillSubtree(
  keyPrefix: string,
  descriptor: FieldDescriptor,
  value: unknown
): void {
  const { setValue, setArrayCount } = useBindingsStore.getState();

  function fill(d: FieldDescriptor, v: unknown) {
    if (v === undefined || v === null) return;

    if (d.base === "array") {
      if (!Array.isArray(v)) return;
      const count = d.fixedLength ?? v.length;
      if (d.fixedLength === undefined) {
        setArrayCount(`${keyPrefix}:${d.path}`, Math.max(1, count));
      }
      for (let i = 0; i < count; i++) {
        fill(buildField(d.elementParam!, `${d.path}.${i}`), v[i]);
      }
      return;
    }

    if (d.base === "tuple") {
      for (const component of d.components ?? []) {
        const key = component.path.split(".").at(-1)!;
        const member = Array.isArray(v)
          ? v[Number(key)]
          : (v as Record<string, unknown>)[key];
        fill(component, member);
      }
      return;
    }

    if (d.base === "json") {
      setValue(`${keyPrefix}:${d.path}`, JSON.stringify(v));
      return;
    }

    if (typeof v === "object") return; // object onto scalar leaf — skip
    setValue(`${keyPrefix}:${d.path}`, stringifyBoundValue(v));
  }

  fill(descriptor, value);
}
