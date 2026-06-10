import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Read a nested value from an object using a dot path, e.g. "data.payload.deadline".
 * Numeric segments index into arrays ("items.0.id").
 */
export function getPath(obj: unknown, path: string): unknown {
  if (!path) return obj
  return path.split(".").reduce<unknown>((acc, key) => {
    if (acc === null || acc === undefined) return undefined
    if (Array.isArray(acc)) return acc[Number(key)]
    if (typeof acc === "object") return (acc as Record<string, unknown>)[key]
    return undefined
  }, obj)
}
