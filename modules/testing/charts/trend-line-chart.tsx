"use client";

import { useId, useState } from "react";

/**
 * Small-multiple line chart for run history.
 *
 * Inline SVG rather than a charting dependency: the same markup is reused by the
 * offline HTML report, which must stay self-contained.
 *
 * Colour is carried by tokens validated for CVD separation and contrast; series
 * identity is never colour-alone — two series always get a legend, and values
 * are readable from the tooltip and the table view beneath.
 */

export type TrendSeries = {
  id: string;
  label: string;
  /** Token name, so a chart never hardcodes a colour. */
  color: "series-primary" | "series-secondary";
  points: number[];
};

const WIDTH = 640;
const HEIGHT = 180;
const PADDING = { top: 12, right: 12, bottom: 22, left: 40 };

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / magnitude) * magnitude;
}

export function TrendLineChart({
  series,
  labels,
  formatValue,
  emptyMessage = "Not enough runs yet",
}: {
  series: TrendSeries[];
  labels: string[];
  formatValue: (value: number) => string;
  emptyMessage?: string;
}) {
  const titleId = useId();
  const [active, setActive] = useState<number | null>(null);

  const length = Math.max(0, ...series.map((entry) => entry.points.length));
  if (length < 2) {
    return <p className="py-6 text-center text-xs text-muted-foreground">{emptyMessage}</p>;
  }

  const max = niceMax(Math.max(1, ...series.flatMap((entry) => entry.points)));
  const plotWidth = WIDTH - PADDING.left - PADDING.right;
  const plotHeight = HEIGHT - PADDING.top - PADDING.bottom;
  const x = (index: number) => PADDING.left + (index / (length - 1)) * plotWidth;
  const y = (value: number) => PADDING.top + plotHeight - (value / max) * plotHeight;

  const ticks = [0, max / 2, max];

  return (
    <div className="flex flex-col gap-2">
      {series.length > 1 && (
        <ul className="flex flex-wrap items-center gap-3">
          {series.map((entry) => (
            <li key={entry.id} className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ background: `var(--${entry.color})` }}
              />
              {entry.label}
            </li>
          ))}
        </ul>
      )}

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="h-44 w-full"
        role="img"
        aria-labelledby={titleId}
        onMouseLeave={() => setActive(null)}
      >
        <title id={titleId}>
          {series.map((entry) => entry.label).join(" and ")} across the last {length} runs
        </title>

        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={PADDING.left}
              x2={WIDTH - PADDING.right}
              y1={y(tick)}
              y2={y(tick)}
              stroke="var(--chart-grid)"
              strokeWidth={1}
            />
            <text
              x={PADDING.left - 6}
              y={y(tick) + 3}
              textAnchor="end"
              className="fill-muted-foreground text-[9px]"
            >
              {formatValue(tick)}
            </text>
          </g>
        ))}

        {series.map((entry) => (
          <polyline
            key={entry.id}
            fill="none"
            stroke={`var(--${entry.color})`}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={entry.points.map((value, index) => `${x(index)},${y(value)}`).join(" ")}
          />
        ))}

        {active !== null && (
          <line
            x1={x(active)}
            x2={x(active)}
            y1={PADDING.top}
            y2={PADDING.top + plotHeight}
            stroke="var(--chart-grid)"
            strokeWidth={2}
          />
        )}

        {series.map((entry) =>
          active !== null && entry.points[active] !== undefined ? (
            <circle
              key={`${entry.id}-marker`}
              cx={x(active)}
              cy={y(entry.points[active])}
              r={4}
              fill={`var(--${entry.color})`}
              stroke="var(--card)"
              strokeWidth={2}
            />
          ) : null
        )}

        {/* Hit targets are full-height columns, far larger than the marks. */}
        {Array.from({ length }, (_unused, index) => (
          <rect
            key={index}
            x={x(index) - plotWidth / (length - 1) / 2}
            y={PADDING.top}
            width={plotWidth / (length - 1)}
            height={plotHeight}
            fill="transparent"
            onMouseEnter={() => setActive(index)}
          />
        ))}
      </svg>

      <p className="min-h-4 text-xs text-muted-foreground" aria-live="polite">
        {active === null
          ? `${length} runs · oldest to newest`
          : `${labels[active] ?? `Run ${active + 1}`} — ${series
              .map((entry) => `${entry.label} ${formatValue(entry.points[active] ?? 0)}`)
              .join(" · ")}`}
      </p>
    </div>
  );
}
