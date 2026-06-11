"use client";

import type { ReactNode } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import type { BindingSource } from "@/lib/stores/bindings-store";
import type { FieldDescriptor } from "@/components/contract/types";
import { usePanelId } from "@/components/panels/panel-context";
import { cn } from "@/lib/utils";

/** Standard payload carried by every value drag in the app. */
export type DragPayload = {
  source: BindingSource;
  value: unknown;
};

/** Standard data attached to every drop target. */
export type DropData = {
  targetKey: string;
  abiType?: string;
  /** Set when the target is an array fieldset accepting whole arrays. */
  arrayTarget?: {
    keyPrefix: string; // `${contractId}:${signature}`
    path: string; // array node path within the fn inputs
    descriptor: FieldDescriptor;
  };
  /** Panel the target lives in — used for z-aware collision. */
  panelId?: string;
};

/**
 * Wrap anything to make it a draggable value with the app-standard payload.
 */
export function DragSource({
  source,
  value,
  children,
  className,
  disabled,
}: {
  source: BindingSource;
  value: unknown;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({
    id: `src:${source.kind}:${source.sourceId}:${source.path}`,
    data: { source, value } satisfies DragPayload,
    disabled,
  });

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={cn(
        "cursor-grab select-none",
        isDragging && "opacity-40",
        className
      )}
    >
      {children}
    </div>
  );
}

/**
 * Wrap anything to make it a standard drop target with the brass hover ring.
 */
export function DropTarget({
  targetKey,
  abiType,
  arrayTarget,
  children,
  className,
}: {
  targetKey: string;
  abiType?: string;
  arrayTarget?: DropData["arrayTarget"];
  children: ReactNode;
  className?: string;
}) {
  const panelId = usePanelId();
  const { setNodeRef, isOver, active } = useDroppable({
    id: `dst:${targetKey}`,
    data: {
      targetKey,
      abiType,
      arrayTarget,
      panelId: panelId ?? undefined,
    } satisfies DropData,
  });

  const isDragging = active !== null;

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "rounded-lg transition-shadow duration-150",
        isDragging && "ring-1 ring-brass/35",
        isOver && "ring-2 ring-brass",
        className
      )}
    >
      {children}
    </div>
  );
}
