"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { EndpointQueryParam } from "@/lib/endpoints/types";

/**
 * Editable list of query parameters for the endpoint form. Each row toggles
 * on/off, and rows are appended to the request URL (and encoded) at Play time.
 */
export function QueryParamsEditor({
  value,
  onChange,
}: {
  value: EndpointQueryParam[];
  onChange: (next: EndpointQueryParam[]) => void;
}) {
  function update(index: number, patch: Partial<EndpointQueryParam>) {
    onChange(value.map((param, i) => (i === index ? { ...param, ...patch } : param)));
  }
  function remove(index: number) {
    onChange(value.filter((_, i) => i !== index));
  }
  function add() {
    onChange([...value, { name: "", value: "", required: false, enabled: true }]);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Query parameters</span>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="text-muted-foreground"
          onClick={add}
        >
          <Plus data-icon="inline-start" />
          Add
        </Button>
      </div>
      {value.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          None — add key/value pairs appended to the request URL.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {value.map((param, index) => (
            <div key={index} className="flex items-center gap-2">
              <Switch
                size="sm"
                checked={param.enabled}
                aria-label={`Enable ${param.name || "parameter"}`}
                onCheckedChange={(enabled) => update(index, { enabled })}
              />
              <Input
                className="h-8 flex-1 font-mono text-xs"
                placeholder="name"
                value={param.name}
                onChange={(e) => update(index, { name: e.target.value })}
              />
              <Input
                className="h-8 flex-1 font-mono text-xs"
                placeholder="value"
                value={param.value}
                onChange={(e) => update(index, { value: e.target.value })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${param.name || "parameter"}`}
                className="text-muted-foreground hover:text-destructive"
                onClick={() => remove(index)}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
