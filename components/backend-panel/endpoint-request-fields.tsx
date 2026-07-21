"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useEndpointsStore, type EndpointConfig } from "@/lib/stores/endpoints-store";

function EditableValue({
  label,
  value,
  placeholder,
  onCommit,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  function commit() {
    if (draft !== value) onCommit(draft);
  }
  return (
    <Input
      value={draft}
      placeholder={placeholder}
      aria-label={label}
      data-no-drag
      className="h-7 font-mono text-[11px]"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit();
        if (event.key === "Escape") setDraft(value);
      }}
    />
  );
}

export function EndpointRequestFields({ endpoint }: { endpoint: EndpointConfig }) {
  const updateEndpoint = useEndpointsStore((state) => state.updateEndpoint);
  const pathParams = Object.entries(endpoint.pathParams ?? {});
  const queryParams = endpoint.queryParams ?? [];
  const headers = Object.entries(endpoint.headers ?? {});
  if (pathParams.length === 0 && queryParams.length === 0 && headers.length === 0) {
    return null;
  }

  function update(patch: Partial<EndpointConfig>) {
    updateEndpoint(endpoint.id, { ...endpoint, ...patch });
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border border-dashed p-2">
      <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
        Request values
      </span>
      {pathParams.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium">Path parameters</span>
          {pathParams.map(([name, value]) => (
            <label key={name} className="grid grid-cols-[minmax(6rem,0.4fr)_1fr] items-center gap-2">
              <span className="truncate font-mono text-[11px] text-brass" title={name}>
                {name} <span className="text-destructive">*</span>
              </span>
              <EditableValue
                key={`${name}:${value}`}
                label={`Path parameter ${name}`}
                value={value}
                placeholder="required"
                onCommit={(next) =>
                  update({ pathParams: { ...endpoint.pathParams, [name]: next } })
                }
              />
            </label>
          ))}
        </div>
      ) : null}

      {queryParams.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium">Query parameters</span>
          {queryParams.map((parameter, index) => (
            <div
              key={`${parameter.name}-${index}`}
              className="grid grid-cols-[1rem_minmax(6rem,0.4fr)_1fr] items-center gap-2"
            >
              <Switch
                size="sm"
                aria-label={`Enable query parameter ${parameter.name}`}
                checked={parameter.enabled}
                disabled={parameter.required}
                onCheckedChange={(checked) =>
                  update({
                    queryParams: queryParams.map((item, itemIndex) =>
                      itemIndex === index
                        ? { ...item, enabled: checked }
                        : item
                    ),
                  })
                }
              />
              <span className="truncate font-mono text-[11px] text-brass" title={parameter.name}>
                {parameter.name}
                {parameter.required ? <span className="text-destructive"> *</span> : null}
              </span>
              <EditableValue
                key={`${parameter.name}:${parameter.value}`}
                label={`Query parameter ${parameter.name}`}
                value={parameter.value}
                onCommit={(next) =>
                  update({
                    queryParams: queryParams.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, value: next } : item
                    ),
                  })
                }
              />
            </div>
          ))}
        </div>
      ) : null}

      {headers.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium">Headers</span>
          {headers.map(([name, value]) => (
            <label key={name} className="grid grid-cols-[minmax(6rem,0.4fr)_1fr] items-center gap-2">
              <span className="truncate font-mono text-[11px] text-brass" title={name}>
                {name}
              </span>
              <EditableValue
                key={`${name}:${value}`}
                label={`Header ${name}`}
                value={value}
                placeholder="value"
                onCommit={(next) =>
                  update({ headers: { ...endpoint.headers, [name]: next } })
                }
              />
            </label>
          ))}
          <p className="text-[10px] text-muted-foreground">
            Header values are saved with this team endpoint; avoid long-lived secrets.
          </p>
        </div>
      ) : null}
    </div>
  );
}
