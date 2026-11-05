"use client";

import { Badge } from "@/components/ui/badge";
import { AUTOMATION_TYPES, AUTOMATION_TYPE_META, type AutomationType } from "@/lib/automations/types";
import { TYPE_ICON } from "../utils/type-icons";

export function TypePicker({ onChoose }: { onChoose: (type: AutomationType) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {AUTOMATION_TYPES.map((type) => {
        const meta = AUTOMATION_TYPE_META[type];
        const Icon = TYPE_ICON[type];
        return (
          <button
            key={type}
            type="button"
            onClick={() => onChoose(type)}
            className="flex gap-3 rounded-lg border p-3 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-brass/50 hover:bg-muted/40"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-muted"><Icon className="size-4 text-brass" /></span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="flex items-center gap-2 text-sm font-medium">{meta.label}<Badge variant="outline" className="text-[10px] capitalize">{meta.scope}</Badge></span>
              <span className="text-xs text-muted-foreground">{meta.description}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
