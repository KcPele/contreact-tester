"use client";

import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { BindingChip } from "@/components/shared/binding-chip";
import { DropTarget } from "@/components/shared/dnd-wrappers";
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
  const arrayKey = state.keyFor(descriptor.path);

  return (
    <DropTarget
      targetKey={arrayKey}
      abiType={descriptor.abiType}
      arrayTarget={{
        keyPrefix: state.keyPrefix,
        path: descriptor.path,
        descriptor,
      }}
    >
      <fieldset className="flex flex-col gap-3 rounded-md border border-dashed p-3">
        <legend className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
          {descriptor.label}{" "}
          <span className="font-mono">({descriptor.abiType})</span>
          <BindingChip targetKey={arrayKey} />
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
    </DropTarget>
  );
}

function LeafField({ descriptor, state }: ParamFieldProps) {
  const key = state.keyFor(descriptor.path);
  const value = state.getValue(descriptor.path);
  // Show the error once the field has been touched OR holds a value — so
  // invalid drag-dropped values explain themselves immediately.
  const error =
    state.touched[descriptor.path] || value !== ""
      ? state.errorFor(descriptor)
      : null;

  return (
    <Field data-invalid={error ? true : undefined}>
      <div className="flex items-center justify-between gap-2">
        <FieldLabel htmlFor={key} className="shrink-0">
          {descriptor.label}{" "}
          <Badge variant="outline" className="font-mono text-[10px]">
            {descriptor.abiType}
          </Badge>
        </FieldLabel>
        <div className="flex min-w-0 justify-end">
          <BindingChip targetKey={key} />
        </div>
      </div>
      <DropTarget targetKey={key} abiType={descriptor.abiType}>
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
          <div className="flex items-center gap-1.5">
            <Input
              id={key}
              value={value}
              placeholder={placeholderFor(descriptor)}
              className={cn(
                "flex-1",
                descriptor.base !== "string" && "font-mono text-xs"
              )}
              onChange={(e) => state.setValue(descriptor.path, e.target.value)}
              onBlur={() => state.markTouched(descriptor.path)}
              aria-invalid={error ? true : undefined}
            />
            {descriptor.base === "uint" || descriptor.base === "int" ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Scale ${descriptor.label}`}
                    className="shrink-0 text-muted-foreground"
                  >
                    Scale
                    <ChevronDown data-icon="inline-end" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuGroup>
                    {SCALE_OPTIONS.map((n) => (
                      <DropdownMenuItem
                        key={n}
                        className="font-mono text-xs"
                        disabled={!value.trim()}
                        onClick={() => {
                          state.setValue(
                            descriptor.path,
                            scaleByPow10(value, n)
                          );
                          state.markTouched(descriptor.path);
                        }}
                      >
                        ×10
                        <sup>{n}</sup>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        )}
      </DropTarget>
      {error ? (
        <FieldError>{error}</FieldError>
      ) : descriptor.base === "json" ? (
        <FieldDescription>
          Deeply nested type — enter the value as JSON (or drop a subtree).
        </FieldDescription>
      ) : null}
    </Field>
  );
}

const SCALE_OPTIONS = [6, 8, 9, 12, 15, 18];

/**
 * Multiply a decimal string by 10^n with string math — token amounts exceed
 * Number precision, so no float pass. "1.5" ×10^6 → "1500000".
 */
function scaleByPow10(value: string, n: number): string {
  const match = value.trim().match(/^(-?)(\d+)(?:\.(\d+))?$/);
  if (!match) return value;
  const [, sign, whole, frac = ""] = match;
  const digits = whole + frac.padEnd(n, "0").slice(0, n);
  const rest = frac.slice(n);
  const shifted = digits.replace(/^0+(?=\d)/, "") + (rest ? `.${rest}` : "");
  return sign + shifted;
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
