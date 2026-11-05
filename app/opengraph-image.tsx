import { ImageResponse } from "next/og";
import { FALLBACK_PALETTE as P } from "@/lib/audit/export/palette";
import { SITE } from "@/lib/seo/site";

export const alt = `${SITE.name} — ${SITE.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const PILLS = ["Backend scans", "Frontend audits", "OpenAPI & Postman", "Automations", "SARIF · PDF · JUnit"];

// Satori can't read CSS variables, so the image uses the report palette that
// mirrors the theme tokens in globals.css.
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: P.surface,
          color: P.ink,
          borderBottom: `16px solid ${P.accent}`,
        }}
      >
        <div style={{ display: "flex", fontSize: 32, color: P.accent, letterSpacing: 2 }}>
          {SITE.name.toUpperCase()}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ display: "flex", fontSize: 72, fontWeight: 700, lineHeight: 1.1 }}>
            API security audits, testing and automations
          </div>
          <div style={{ display: "flex", fontSize: 30, color: P.muted }}>
            Scan endpoints, grade findings against OWASP, and re-run on every push.
          </div>
        </div>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          {PILLS.map((pill) => (
            <div
              key={pill}
              style={{
                display: "flex",
                fontSize: 24,
                padding: "10px 22px",
                borderRadius: 999,
                border: `2px solid ${P.border}`,
                color: P.ink,
              }}
            >
              {pill}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
