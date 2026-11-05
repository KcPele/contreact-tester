"use client";

import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import type { ImportAction } from "@/lib/swagger/plan";
import { cn } from "@/lib/utils";

const ACTION_LABELS = {
  create: "new",
  update: "safe update",
  conflict: "conflict",
} as const;

export function SelectionBox({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return <Switch size="sm" checked={checked} aria-label={label} onCheckedChange={onChange} />;
}

type Props = {
  grouped: Array<[string, ImportAction[]]>;
  selected: ReadonlySet<string>;
  onToggleAction: (action: ImportAction, checked: boolean) => void;
  onToggleMany: (actions: ImportAction[], checked: boolean) => void;
};

/** Operations from a parsed spec, grouped by tag, with per-item selection. */
export function ImportActionList({ grouped, selected, onToggleAction, onToggleMany }: Props) {
  return (
    <div className="max-h-[55vh] min-h-0 flex-1 overflow-y-auto rounded-lg border">
      <div className="flex flex-col gap-4 p-3">
        {grouped.map(([tag, actions]) => {
          const safe = actions.filter((action) => action.kind !== "conflict");
          const checked = safe.length > 0 && safe.every((action) => selected.has(action.key));
          return (
            <section key={tag} className="flex flex-col gap-2">
              <div className="flex items-center justify-between border-b pb-1.5">
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <SelectionBox
                    checked={checked}
                    label={`Select tag ${tag}`}
                    onChange={(next) => onToggleMany(actions, next)}
                  />
                  {tag}
                </label>
                <span className="text-xs text-muted-foreground">{actions.length}</span>
              </div>
              {actions.map((action) => (
                <label
                  key={action.key}
                  className={cn(
                    " cursor-pointer flex items-start gap-2 rounded-md border p-2.5",
                    action.kind === "conflict" && "border-warning/40 bg-warning/5"
                  )}
                >
                <div className="flex w-fit gap-1 items-center">
                    <SelectionBox
                    checked={selected.has(action.key)}
                    label={`Import ${action.key}`}
                    onChange={(next) => onToggleAction(action, next)}
                  />
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {action.operation.method}
                  </Badge>
                </div>
                 <div className="flex-1 flex justify-between w-full">
                   <span className="min-w-0">
                    <span className="block truncate font-mono text-xs">
                      {action.operation.path}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {action.operation.summary}
                    </span>
                    {action.reason ? (
                      <span className="block text-[10px] text-warning">{action.reason}</span>
                    ) : null}
                    {action.operation.warnings.length > 0 ? (
                      <span className="block text-[10px] text-muted-foreground">
                        {action.operation.warnings.join(" ")}
                      </span>
                    ) : null}
                  </span>
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-[10px]",
                      action.kind === "conflict" && "border-warning text-warning"
                    )}
                  >
                    {ACTION_LABELS[action.kind]}
                  </Badge>
                 </div>
                </label>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
