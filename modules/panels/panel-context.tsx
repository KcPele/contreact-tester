"use client";

import { createContext, useContext } from "react";
import type { PanelId } from "@/lib/stores/panels-store";

/**
 * Which floating panel a subtree renders in — drop targets read this so
 * collision detection can prefer the top-most panel under the pointer.
 */
export const PanelIdContext = createContext<PanelId | null>(null);

export function usePanelId(): PanelId | null {
  return useContext(PanelIdContext);
}
