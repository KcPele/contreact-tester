"use client";

import { useDroppable } from "@dnd-kit/core";
import { Plus, Trash2, Unlink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useBindingsStore } from "@/lib/stores/bindings-store";
import { useEndpointsStore } from "@/lib/stores/endpoints-store";
import { cn } from "@/lib/utils";
import type { FieldDescriptor } from "./types";
import type { InputState } from "./hooks/use-input-state";
import { buildField } from "./utils/abi-form";

type ParamFieldProps = {
  descriptor: FieldDescriptor;
  state: InputState;
};

export function ParamField({ descriptor, state }: ParamFieldProps) {
  if (descriptor.base === "tuple") {
    return (
      <fieldset className="flex flex-col gap-3 rounded-md border border-dashed p-3">
        <legend className="px-1 text-xs text-muted-foreground">
          {descriptor.label}{" "}
          <span className="font-mono">({descriptor.abiType})</span>
        </legend>
        {(descriptor.components ?? []).map((component) => (
          <ParamField
            key={component.path}
            descriptor={component}
            state={state}
          />
        ))}
      </fieldset>
    );
  }

  if (descriptor.base === "array") {
    return <ArrayField descriptor={descriptor} state={state} />;
  }

  return <LeafField descriptor={descriptor} state={state} />;
}

function ArrayField({ descriptor, state }: ParamFieldProps) {
  const count = descriptor.fixedLength ?? state.getCount(descriptor.path);
  const isFixed = descriptor.fixedLength !== undefined;

  return (
    <fieldset className="flex flex-col gap-3 rounded-md border border-dashed p-3">
      <legend className="px-1 text-xs text-muted-foreground">
        {descriptor.label}{" "}
        <span className="font-mono">({descriptor.abiType})</span>
      </legend>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-end gap-2">
          <div className="flex-1">
            <ParamField
              descriptor={buildField(
                descriptor.elementParam!,
                `${descriptor.path}.${i}`
              )}
              state={state}
            />
          </div>
          {!isFixed && count > 1 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Remove element"
              className="text-muted-foreground"
              onClick={() => state.setCount(descriptor.path, count - 1)}
            >
              <Trash2 />
            </Button>
          ) : null}
        </div>
      ))}
      {!isFixed ? (
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="self-start"
          onClick={() => state.setCount(descriptor.path, count + 1)}
        >
          <Plus data-icon="inline-start" />
          Add element
        </Button>
      ) : null}
    </fieldset>
  );
}

function LeafField({ descriptor, state }: ParamFieldProps) {
  const key = state.keyFor(descriptor.path);
  const value = state.getValue(descriptor.path);
  const error = state.touched[descriptor.path]
    ? state.errorFor(descriptor)
    : null;
  const binding = useBindingsStore((s) => s.bindings[key]);
  const clearBinding = useBindingsStore((s) => s.clearBinding);
  const endpointName = useEndpointsStore((s) =>
    binding
      ? s.endpoints.find((e) => e.id === binding.endpointId)?.name
      : undefined
  );
  // A binding is stale until its endpoint has been played this session.
  const isStale = useEndpointsStore((s) =>
    binding ? s.responses[binding.endpointId] === undefined : false
  );

  const { setNodeRef, isOver, active } = useDroppable({
    id: `dst:${key}`,
    data: { inputKey: key, abiType: descriptor.abiType },
  });

  const isDragging = active !== null;

  return (
    <Field data-invalid={error ? true : undefined}>
      <div className="flex items-center justify-between gap-2">
        <FieldLabel htmlFor={key}>
          {descriptor.label}{" "}
          <Badge variant="outline" className="font-mono text-[10px]">
            {descriptor.abiType}
          </Badge>
        </FieldLabel>
        {binding ? (
          <Badge
            variant="secondary"
            className={cn(
              "max-w-56 gap-1 border-brass/40 text-brass",
              isStale && "border-dashed text-muted-foreground"
            )}
            title={
              isStale
                ? "Play the endpoint to refresh this value"
                : undefined
            }
          >
            <span className="truncate">
              {endpointName ?? "endpoint"}: {binding.responsePath}
              {isStale ? " (stale)" : ""}
            </span>
            <button
              type="button"
              aria-label="Remove binding"
              className="hover:text-foreground"
              onClick={() => clearBinding(key)}
            >
              <Unlink className="size-3" />
            </button>
          </Badge>
        ) : null}
      </div>
      <div
        ref={setNodeRef}
        className={cn(
          "rounded-lg transition-shadow duration-150",
          isDragging && "ring-1 ring-brass/35",
          isOver && "ring-2 ring-brass"
        )}
      >
        {descriptor.base === "bool" ? (
          <Select
            value={value || undefined}
            onValueChange={(v) => {
              state.setValue(descriptor.path, v);
              state.markTouched(descriptor.path);
            }}
          >
            <SelectTrigger id={key} className="w-full">
              <SelectValue placeholder="true / false" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="true">true</SelectItem>
                <SelectItem value="false">false</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        ) : (
          <Input
            id={key}
            value={value}
            placeholder={placeholderFor(descriptor)}
            className={cn(
              descriptor.base !== "string" && "font-mono text-xs"
            )}
            onChange={(e) => state.setValue(descriptor.path, e.target.value)}
            onBlur={() => state.markTouched(descriptor.path)}
            aria-invalid={error ? true : undefined}
          />
        )}
      </div>
      {error ? (
        <FieldError>{error}</FieldError>
      ) : descriptor.base === "json" ? (
        <FieldDescription>
          Deeply nested type — enter the value as JSON.
        </FieldDescription>
      ) : null}
    </Field>
  );
}

function placeholderFor(descriptor: FieldDescriptor): string {
  switch (descriptor.base) {
    case "address":
      return "0x…";
    case "uint":
      return "0";
    case "int":
      return "0";
    case "bytes":
      return descriptor.size ? `0x… (${descriptor.size} bytes)` : "0x…";
    case "json":
      return "[…] or {…}";
    default:
      return descriptor.abiType;
  }
}
