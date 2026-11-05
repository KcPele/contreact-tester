import type { AuditSeverity } from "../types";

/**
 * Colours embedded in standalone exports (HTML/PDF), which cannot read the
 * app's CSS variables once downloaded. The client builds this from the live
 * theme tokens (see `readThemePalette`); these values are only the fallback
 * for server-side and test exports.
 */
export type ReportPalette = Record<AuditSeverity, string> & {
  ink: string;
  muted: string;
  surface: string;
  border: string;
  accent: string;
};

export const FALLBACK_PALETTE: ReportPalette = {
  critical: "#b3261e",
  high: "#d0532a",
  medium: "#c98a1a",
  low: "#3b72b0",
  info: "#857b70",
  ink: "#2b2520",
  muted: "#6f665d",
  surface: "#fbf8f0",
  border: "#e4ddd0",
  accent: "#a8832f",
};

export const PALETTE_TOKENS: Record<keyof ReportPalette, string> = {
  critical: "--severity-critical",
  high: "--severity-high",
  medium: "--severity-medium",
  low: "--severity-low",
  info: "--severity-info",
  ink: "--foreground",
  muted: "--muted-foreground",
  surface: "--card",
  border: "--border",
  accent: "--brass",
};
