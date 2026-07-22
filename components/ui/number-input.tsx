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
  onBlur,
  ...props
}: NumberInputProps) {
  const [internal, setInternal] = React.useState(() => String(externalValue ?? ""));
  const [focused, setFocused] = React.useState(false);

  // Sync from parent when not focused (e.g. external reset)
  React.useEffect(() => {
    if (!focused) {
      setInternal(externalValue == null || externalValue === "" ? "" : String(externalValue));
    }
  }, [externalValue, focused]);

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const raw = event.target.value;
    setInternal(raw);

    if (onValueChange) {
      onValueChange(raw === "" ? undefined : Number(raw));
    }
    onChange?.(event);
  }

  function handleFocus(event: React.FocusEvent<HTMLInputElement>) {
    setFocused(true);
    props.onFocus?.(event);
  }

  function handleBlur(event: React.FocusEvent<HTMLInputElement>) {
    setFocused(false);
    // Re-sync with parent value on blur
    if (externalValue != null && externalValue !== "") {
      setInternal(String(externalValue));
    }
    onBlur?.(event);
  }

  return (
    <input
      type="number"
      inputMode="decimal"
      data-slot="input"
      value={internal}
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
      {...props}
    />
  );
}

export { NumberInput };
export type { NumberInputProps };
