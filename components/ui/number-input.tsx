"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

type NumberInputProps = Omit<
  React.ComponentProps<"input">,
  "type" | "value" | "onChange"
> & {
  value: number | string;
  onValueChange?: (value: number | undefined) => void;
  /** Falls back to standard onChange when onValueChange is not provided. */
  onChange?: React.ChangeEventHandler<HTMLInputElement>;
};

/**
 * A number input that:
 * - hides browser-native spinner arrows
 * - allows the field to be fully cleared (empty string)
 * - accepts keyboard input naturally
 *
 * Uses internal string state so the user can freely clear / type, then
 * commits the parsed number to the parent via `onValueChange` on every
 * keystroke (parent receives `undefined` when the field is empty).
 */
function NumberInput({
  className,
  value: externalValue,
  onValueChange,
  onChange,
  onFocus,
  onBlur,
  ...props
}: NumberInputProps) {
  const externalText = externalValue == null ? "" : String(externalValue);
  const [internal, setInternal] = React.useState(externalText);
  const [focused, setFocused] = React.useState(false);

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const raw = event.target.value;
    setInternal(raw);

    if (onValueChange) {
      onValueChange(raw === "" ? undefined : Number(raw));
    }
    onChange?.(event);
  }

  function handleFocus(event: React.FocusEvent<HTMLInputElement>) {
    setInternal(externalText);
    setFocused(true);
    onFocus?.(event);
  }

  function handleBlur(event: React.FocusEvent<HTMLInputElement>) {
    setFocused(false);
    onBlur?.(event);
  }

  return (
    <input
      {...props}
      type="number"
      inputMode="decimal"
      data-slot="input"
      value={focused ? internal : externalText}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      className={cn(
        // base styles (same as Input)
        "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        // hide spinner arrows across all browsers
        "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
        className,
      )}
    />
  );
}

export { NumberInput };
export type { NumberInputProps };
