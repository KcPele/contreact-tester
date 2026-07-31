"use client";

import { useState } from "react";

/**
 * Horizontal bars for coverage dimensions.
 *
 * One measure across categories, so it is a single-hue chart: the categories are
 * named on the axis, and colour carries no identity. Every bar is directly
 * labelled, which keeps the value readable without a tooltip and without a
 * legend.
 */

export type DimensionBar = {
  id: string;
  label: string;
  /** 0–10000 basis points, or null when the dimension cannot be measured. */
  basisPoints: number | null;
  detail: string;
  hint?: string;
};

export function DimensionBarChart({ bars }: { bars: DimensionBar[] }) {
  const [active, setActive] = useState<string | null>(null);

  if (bars.length === 0) {
    return <p className="py-6 text-center text-xs text-muted-foreground">Nothing to measure yet</p>;
  }

  return (
    <ul className="flex flex-col gap-2">
      {bars.map((bar) => {
        const measured = bar.basisPoints !== null;
        const percent = measured ? (bar.basisPoints ?? 0) / 100 : 0;
        return (
          <li
            key={bar.id}
            className="flex flex-col gap-1"
            onMouseEnter={() => setActive(bar.id)}
            onMouseLeave={() => setActive(null)}
          >
            <div className="flex items-baseline justify-between gap-3 text-xs">
              <span className="font-medium">{bar.label}</span>
              <span className="tabular-nums text-muted-foreground">
                {measured ? `${percent.toFixed(0)}%` : "—"} · {bar.detail}
              </span>
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-muted"
              role="meter"
              aria-valuenow={measured ? Math.round(percent) : undefined}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${bar.label} coverage`}
            >
              {/* Rounded data-end anchored to the baseline, 2px surface gap. */}
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{
                  width: `${Math.max(measured && percent > 0 ? 2 : 0, percent)}%`,
                  background: "var(--series-primary)",
                }}
              />
            </div>
            {active === bar.id && bar.hint && (
              <p className="text-xs text-muted-foreground">{bar.hint}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
