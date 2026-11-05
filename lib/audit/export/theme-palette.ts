import { FALLBACK_PALETTE, PALETTE_TOKENS, type ReportPalette } from "./palette";

/**
 * Resolves the live theme tokens to hex so exports match whatever
 * globals.css defines. A 1×1 canvas converts any CSS colour (oklch included).
 */
export function readThemePalette(): ReportPalette {
  if (typeof document === "undefined") return FALLBACK_PALETTE;
  const styles = getComputedStyle(document.documentElement);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return FALLBACK_PALETTE;
  const palette = { ...FALLBACK_PALETTE };
  // Composite translucent tokens (e.g. --border) over the card surface.
  const surface = styles.getPropertyValue(PALETTE_TOKENS.surface).trim() || FALLBACK_PALETTE.surface;
  for (const [key, token] of Object.entries(PALETTE_TOKENS) as Array<[keyof ReportPalette, string]>) {
    const value = styles.getPropertyValue(token).trim();
    if (!value) continue;
    context.fillStyle = FALLBACK_PALETTE.surface;
    context.fillStyle = surface;
    context.fillRect(0, 0, 1, 1);
    context.fillStyle = FALLBACK_PALETTE[key];
    context.fillStyle = value;
    context.fillRect(0, 0, 1, 1);
    const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
    palette[key] = `#${[red, green, blue].map((channel) => (channel ?? 0).toString(16).padStart(2, "0")).join("")}`;
  }
  return palette;
}
