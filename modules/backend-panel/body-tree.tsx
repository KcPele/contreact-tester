"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { BindingChip } from "@/components/shared/binding-chip";
import { DropTarget } from "@/components/shared/dnd-wrappers";
import { bodyTargetKey } from "@/lib/stores/bindings-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { parseBodyTree, type BodyNode } from "@/lib/json-tree";

/**
 * The endpoint's JSON body as editable, droppable leaves. Dropping a value
 * creates a live binding — replaying the source refreshes the body.
 */
export function BodyTree({ endpointId, body }: { endpointId: string; body: string }) {
  const tree = parseBodyTree(body);

  if (!tree.ok) {
    return (
      <p className="text-xs text-destructive">
        {tree.error} Fix it via the edit (pencil) button.
      </p>
    );
  }
  if (tree.nodes.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        Empty body — add JSON via the edit (pencil) button, then drag values
        onto its fields.
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-1.5">
      {tree.nodes.map((node) => (
        <BodyLeaf key={node.jsonPath} endpointId={endpointId} node={node} />
      ))}
    </ul>
  );
}

function BodyLeaf({
  endpointId,
  node,
}: {
  endpointId: string;
  node: BodyNode;
}) {
  const setBodyValue = useEndpointsStore((s) => s.setBodyValue);
  const [draft, setDraft] = useState<string | null>(null);
  const targetKey = bodyTargetKey(endpointId, node.jsonPath);

  function commit() {
    if (draft !== null && draft !== node.raw) {
      setBodyValue(endpointId, node.jsonPath, draft);
    }
    setDraft(null);
  }

  return (
    <li className="flex flex-col gap-1">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span
          className="shrink-0 truncate font-mono text-[11px] text-brass"
          title={node.jsonPath}
        >
          {node.jsonPath}
        </span>
        <div className="flex min-w-0 justify-end">
          <BindingChip targetKey={targetKey} />
        </div>
      </div>
      <DropTarget targetKey={targetKey}>
        <Input
          value={draft ?? node.raw}
          data-no-drag
          className="h-7 font-mono text-[11px]"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setDraft(null);
          }}
          aria-label={`Body field ${node.jsonPath}`}
        />
      </DropTarget>
    </li>
  );
}
