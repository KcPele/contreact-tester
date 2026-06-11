"use client";

import { Unlink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useBindingMeta } from "./use-binding-meta";

/** Small brass chip describing a target's binding, with unbind ×. */
export function BindingChip({ targetKey }: { targetKey: string }) {
  const { binding, label, isStale, clear } = useBindingMeta(targetKey);
  if (!binding) return null;

  return (
    <Badge
      variant="secondary"
      className={cn(
        // Flexible width: use whatever space the row offers, truncate only
        // when squeezed.
        "min-w-0 max-w-full gap-1 border-brass/40 text-brass",
        isStale && "border-dashed text-muted-foreground"
      )}
      title={isStale ? "Run the source again to refresh this value" : label}
    >
      <span className="truncate">
        {label}
        {isStale ? " (stale)" : ""}
      </span>
      <button
        type="button"
        aria-label="Remove binding"
        className="hover:text-foreground"
        onClick={clear}
      >
        <Unlink className="size-3" />
      </button>
    </Badge>
  );
}
