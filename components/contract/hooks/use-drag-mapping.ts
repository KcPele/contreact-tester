"use client";

import { useCallback, useState } from "react";
import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core";
import { toast } from "sonner";
import {
  useBindingsStore,
  parseBodyTargetKey,
} from "@/lib/stores/bindings-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { stringifyBoundValue } from "@/lib/bindings/sources";
import { fillSubtree } from "@/lib/bindings/fill-subtree";
import { handleDebugDrop } from "@/lib/debug/drop-registry";
import type { DragPayload, DropData } from "@/components/shared/dnd-wrappers";

/**
 * The app-wide drop router: contract inputs, endpoint body leaves, and
 * array fieldsets all resolve here with one payload shape.
 */
export function useDragMapping() {
  const setValue = useBindingsStore((s) => s.setValue);
  const setBinding = useBindingsStore((s) => s.setBinding);
  const setBodyValue = useEndpointsStore((s) => s.setBodyValue);
  const [activeDrag, setActiveDrag] = useState<DragPayload | null>(null);

  const onDragStart = useCallback((event: DragStartEvent) => {
    setActiveDrag((event.active.data.current as DragPayload | undefined) ?? null);
  }, []);

  const onDragEnd = useCallback(
    (event: DragEndEvent) => {
      setActiveDrag(null);
      const payload = event.active.data.current as DragPayload | undefined;
      const target = event.over?.data.current as DropData | undefined;
      if (!payload || !target) return;
      const { source, value } = payload;

      // Debug panel field (calldata decoder, signature debugger).
      if (handleDebugDrop(target.targetKey, value)) return;

      // Whole-array drop onto an array fieldset.
      if (target.arrayTarget) {
        if (!Array.isArray(value)) {
          toast.error("Drop an array onto an array parameter.");
          return;
        }
        const { keyPrefix, path } = target.arrayTarget;
        const descriptor = target.arrayTarget.descriptor;
        fillSubtree(keyPrefix, descriptor, value);
        setBinding(`${keyPrefix}:${path}`, source);
        return;
      }

      // Endpoint body leaf.
      const bodyTarget = parseBodyTargetKey(target.targetKey);
      if (bodyTarget) {
        setBodyValue(
          bodyTarget.endpointId,
          bodyTarget.jsonPath,
          stringifyBoundValue(value)
        );
        setBinding(target.targetKey, source);
        return;
      }

      // Contract input leaf.
      setValue(target.targetKey, stringifyBoundValue(value));
      setBinding(target.targetKey, source);
    },
    [setValue, setBinding, setBodyValue]
  );

  return { activeDrag, onDragStart, onDragEnd };
}
