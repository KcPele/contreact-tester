"use client";

import { useCallback, useState } from "react";
import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core";
import { useBindingsStore } from "@/lib/stores/bindings-store";

export type DragPayload = {
  endpointId: string;
  responsePath: string;
  value: unknown;
};

export function useDragMapping() {
  const setValue = useBindingsStore((s) => s.setValue);
  const setBinding = useBindingsStore((s) => s.setBinding);
  const [activeDrag, setActiveDrag] = useState<DragPayload | null>(null);

  const onDragStart = useCallback((event: DragStartEvent) => {
    const data = event.active.data.current as DragPayload | undefined;
    setActiveDrag(data ?? null);
  }, []);

  const onDragEnd = useCallback(
    (event: DragEndEvent) => {
      setActiveDrag(null);
      const source = event.active.data.current as DragPayload | undefined;
      const target = event.over?.data.current as
        | { inputKey: string }
        | undefined;
      if (!source || !target) return;

      const { value } = source;
      setValue(
        target.inputKey,
        typeof value === "object" && value !== null
          ? JSON.stringify(value)
          : String(value)
      );
      setBinding(target.inputKey, {
        endpointId: source.endpointId,
        responsePath: source.responsePath,
      });
    },
    [setValue, setBinding]
  );

  return { activeDrag, onDragStart, onDragEnd };
}
