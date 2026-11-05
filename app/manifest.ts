import type { MetadataRoute } from "next";
import { FALLBACK_PALETTE } from "@/lib/audit/export/palette";
import { SITE } from "@/lib/seo/site";

// The manifest can't read CSS variables, so it reuses the exported-report
// palette (kept in step with globals.css) instead of hard-coding colours.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE.name,
    short_name: SITE.shortName,
    description: SITE.description,
    start_url: "/dashboard",
    display: "standalone",
    background_color: FALLBACK_PALETTE.surface,
    theme_color: FALLBACK_PALETTE.surface,
    categories: ["developer", "productivity", "security"],
    icons: [
      { src: "/favicon.ico", sizes: "any", type: "image/x-icon" },
      { src: "/favicon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
