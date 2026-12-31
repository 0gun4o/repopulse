"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatCompact, formatDate, formatNumber } from "@/lib/format";
import { niceTicks } from "@/lib/ticks";

const HEIGHT = 200;
const TOP = 12;
const BOTTOM = 24;
const RIGHT = 16;
const PLOT = HEIGHT - TOP - BOTTOM;

export interface Series {
  label: string;
  /** A CSS color. */
  color: string;
}

export interface Row {
  date: string;
  /** One value per series. */
  values: number[];
}

interface ChartProps {
  /** Describes the chart to screen readers. */
  label: string;
  rows: Row[];
  series: Series[];
  /** "line" draws the first series only. "bars" stacks all series. */
  kind: "line" | "bars";
  /** Text before each date in the tooltip, such as "Week of". */
  datePrefix?: string;
  /** Lets a line start above zero, for totals that change little compared to their size. */
  zoom?: boolean;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => entry && setWidth(Math.max(200, entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A column segment with rounded top corners when it is the top of its stack. */
function segment(x: number, y: number, width: number, height: number, rounded: boolean) {
  const r = rounded ? Math.min(4, width / 2, height) : 0;
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`;
}

export function Chart({ label, rows, series, kind, datePrefix = "", zoom = false }: ChartProps) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);

  const totals = rows.map((row) => (kind === "bars" ? row.values.reduce((a, b) => a + b, 0) : (row.values[0] ?? 0)));
  const ticks = niceTicks(zoom ? Math.min(...totals) : 0, Math.max(...totals));
  const low = ticks[0]!;
  const high = ticks.at(-1)!;
  const compact = ticks.map(formatCompact);
  // Close ticks of large numbers would all read "95.1M", so write those out in full.
  const tickLabels = new Set(compact).size === ticks.length ? compact : ticks.map(formatNumber);
  const left = Math.max(...tickLabels.map((text) => text.length)) * 7 + 12;
  const plotWidth = width - left - RIGHT;
  const y = (value: number) => TOP + PLOT * (1 - (value - low) / (high - low));

  const times = rows.map((row) => Date.parse(row.date));
  const start = times[0] ?? 0;
  const span = (times.at(-1) ?? 0) - start || 1;
  const band = plotWidth / Math.max(1, rows.length);
  const x = (index: number) =>
    kind === "bars" ? left + band * (index + 0.5) : left + ((times[index]! - start) / span) * plotWidth;

  function pick(event: PointerEvent<SVGSVGElement>) {
    const position = event.clientX - event.currentTarget.getBoundingClientRect().left;
    let nearest = 0;
    rows.forEach((_, index) => {
      if (Math.abs(x(index) - position) < Math.abs(x(nearest) - position)) nearest = index;
    });
    setActive(nearest);
  }

  function step(event: KeyboardEvent) {
    const last = rows.length - 1;
    const current = active ?? last;
    const next = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, next)));
  }

  const line = kind === "line" ? rows.map((_, i) => `${i ? "L" : "M"}${x(i)},${y(totals[i]!)}`).join("") : "";
  const last = rows.length - 1;
  const middle = Math.floor(last / 2);
  const dateTicks = [...new Set(width < 400 ? [0, last] : [0, middle, last])];
  const activeRow = active === null ? undefined : rows[active];
  const barWidth = Math.max(1, Math.min(24, band - 2));

  return (
    <div>
      {series.length > 1 && (
        <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          {series.map((item) => (
            <li key={item.label} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: item.color }} />
              {item.label}
            </li>
          ))}
        </ul>
      )}
      <div ref={ref} className="relative">
        <svg
          width="100%"
          height={HEIGHT}
          role="img"
          aria-label={`${label}. Use the arrow keys to read values.`}
          tabIndex={0}
          className="touch-pan-y"
          onPointerMove={pick}
          onPointerDown={pick}
          onPointerLeave={() => setActive(null)}
          onKeyDown={step}
          onBlur={() => setActive(null)}
        >
          {ticks.map((tick, index) => (
            <g key={tick}>
              <line x1={left} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} stroke="var(--color-line)" />
              <text x={left - 8} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[11px] tabular-nums">
                {tickLabels[index]}
              </text>
            </g>
          ))}
          {dateTicks.map((index) => (
            <text
              key={index}
              x={index === 0 ? left : index === last ? width - RIGHT : x(index)}
              y={HEIGHT - 6}
              textAnchor={index === 0 ? "start" : index === last ? "end" : "middle"}
              className="fill-muted text-[11px]"
            >
              {formatDate(rows[index]!.date)}
            </text>
          ))}

          {kind === "bars" &&
            rows.map((row, index) => {
              const top = row.values.findLastIndex((value) => value > 0);
              return (
                <g key={row.date} opacity={active === null || active === index ? 1 : 0.5}>
                  {row.values.map((value, s) => {
                    if (value === 0) return null;
                    const below = row.values.slice(0, s).reduce((a, b) => a + b, 0);
                    // A gap of surface color separates stacked segments.
                    const bottom = y(below) - (below > 0 ? 2 : 0);
                    const height = Math.max(1, bottom - y(below + value));
                    return (
                      <path key={s} d={segment(x(index) - barWidth / 2, bottom - height, barWidth, height, s === top)} fill={series[s]!.color} />
                    );
                  })}
                </g>
              );
            })}

          {kind === "line" && (
            <>
              {low === 0 && <path d={`${line}L${x(last)},${y(low)}L${x(0)},${y(low)}Z`} fill={series[0]!.color} opacity="0.1" />}
              <path d={line} fill="none" stroke={series[0]!.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              {active !== null && <line x1={x(active)} x2={x(active)} y1={TOP} y2={TOP + PLOT} stroke="var(--color-muted)" />}
              <circle cx={x(active ?? last)} cy={y(totals[active ?? last]!)} r="4" fill={series[0]!.color} stroke="var(--color-surface)" strokeWidth="2" />
            </>
          )}
        </svg>
        {active !== null && activeRow && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-md border border-line bg-raised px-3 py-2 text-sm shadow-lg"
            style={x(active) < width / 2 ? { left: x(active) + 12 } : { right: width - x(active) + 12 }}
          >
            <div className="text-xs text-muted">
              {datePrefix} {formatDate(activeRow.date)}
            </div>
            {series.map((item, s) => (
              <div key={item.label} className="mt-0.5 flex items-center gap-2">
                <span className="h-0.5 w-3" style={{ background: item.color }} />
                <strong className="font-semibold">{formatNumber(activeRow.values[s] ?? 0)}</strong>
                <span className="text-muted">{item.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <details className="mt-2 text-sm">
        <summary className="text-muted">Show as table</summary>
        <div className="mt-2 max-h-64 overflow-auto" tabIndex={0} role="region" aria-label={`${label}, table`}>
          <table className="w-full text-left tabular-nums">
            <thead className="sticky top-0 bg-surface text-muted">
              <tr>
                <th className="py-1 pr-4 font-normal">Date</th>
                {series.map((item) => (
                  <th key={item.label} className="py-1 pr-4 text-right font-normal">
                    {item.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.toReversed().map((row) => (
                <tr key={row.date} className="border-t border-line">
                  <td className="py-1 pr-4">{formatDate(row.date)}</td>
                  {row.values.map((value, s) => (
                    <td key={s} className="py-1 pr-4 text-right">
                      {formatNumber(value)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
