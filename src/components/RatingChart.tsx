"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export type RatingSeries = {
  category: string;
  label: string;
  color: string;
  points: { t: number; rating: number }[];
};

const PAD = { left: 50, right: 24, top: 24, bottom: 36 };
const RANGES = [
  { months: 1, label: "1M" },
  { months: 3, label: "3M" },
  { months: 12, label: "1Y" },
] as const;

function dayKey(date: Date) {
  return date.toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });
}

function monthDay(ms: number) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Shanghai",
  }).format(new Date(ms));
}

function valueLabel(category: string) {
  return category === "puzzle" ? "Puzzles" : category[0].toUpperCase() + category.slice(1);
}

function niceStep(span: number) {
  const rough = span / 4;
  const power = 10 ** Math.floor(Math.log10(Math.max(1, rough)));
  const fraction = rough / power;
  const factor = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return factor * power;
}

export default function RatingChart({ series }: { series: RatingSeries[] }) {
  const [months, setMonths] = useState<1 | 3 | 12>(1);
  const [hidden, setHidden] = useState<string[]>([]);
  const [hover, setHover] = useState<{ t: number; x: number } | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [width, setWidth] = useState(760);
  const chartRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = chartRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.max(320, Math.round(entry.contentRect.width)));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // The SVG uses CSS pixels as its own units, so labels and strokes stay the
  // same visual size at every breakpoint instead of being scaled with the card.
  const W = width;
  const H = Math.round(Math.min(360, Math.max(206, W * 0.38)));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const now = useMemo(() => Date.now(), []);
  const start = now - months * 30.44 * 86400000;
  const visible = useMemo(
    () => series.filter((entry) => !hidden.includes(entry.category)),
    [series, hidden],
  );

  const prepared = useMemo(() => {
    return visible
      .map((entry) => {
        // Daily last value keeps a 100-attempt session from becoming a scribble.
        const daily = new Map<string, number>();
        let carry: { t: number; rating: number } | null = null;
        for (const point of entry.points) {
          if (point.t < start) {
            carry = point;
            continue;
          }
          daily.set(dayKey(new Date(point.t)), point.rating);
          carry = point;
        }
        let points = Array.from(daily, ([date, rating]) => ({
          t: new Date(`${date}T23:59:00+08:00`).getTime(),
          rating,
        })).sort((a, b) => a.t - b.t);
        if (points.length === 0 && carry) points = [{ ...carry, t: start }];
        if (points.length > 0 && points[points.length - 1].t < now - 86400000) {
          points.push({ t: now, rating: points[points.length - 1].rating });
        }
        return { ...entry, points };
      })
      .filter((entry) => entry.points.length > 0);
  }, [visible, start, now]);

  const bounds = useMemo(() => {
    const values = prepared.flatMap((entry) => entry.points.map((point) => point.rating));
    const min = values.length ? Math.min(...values) : 1400;
    const max = values.length ? Math.max(...values) : 1600;
    let lower = min - 20;
    let upper = max + 20;
    if (upper - lower < 100) {
      const center = (lower + upper) / 2;
      lower = center - 50;
      upper = center + 50;
    }
    const step = niceStep(upper - lower);
    const floor = Math.max(400, Math.floor(lower / step) * step);
    const ceiling = Math.max(floor + step, Math.ceil(upper / step) * step);
    return { min: floor, max: ceiling, step };
  }, [prepared]);

  const x = (t: number) =>
    PAD.left +
    Math.min(
      plotW,
      Math.max(0, ((t - start) / Math.max(1, now - start)) * plotW),
    );
  const y = (rating: number) =>
    PAD.top + ((bounds.max - rating) / Math.max(1, bounds.max - bounds.min)) * plotH;

  const yTicks: number[] = [];
  for (let value = bounds.min; value <= bounds.max + 0.01; value += bounds.step) {
    yTicks.push(Math.round(value));
  }
  const xTickCount = W < 520 ? 4 : W < 900 ? 5 : 7;
  const xTicks = Array.from(
    { length: xTickCount },
    (_, index) => start + ((now - start) * index) / (xTickCount - 1),
  );

  const hoverValues = hover
    ? prepared
        .map((entry) => {
          let point: { t: number; rating: number } | null = null;
          let pointIndex = 0;
          for (let index = 0; index < entry.points.length; index += 1) {
            const candidate = entry.points[index];
            if (candidate.t <= hover.t) {
              point = candidate;
              pointIndex = index;
            } else {
              break;
            }
          }
          return point ? { ...entry, point, pointIndex } : null;
        })
        .filter(
          (
            entry,
          ): entry is RatingSeries & {
            point: { t: number; rating: number };
            pointIndex: number;
          } => entry !== null,
        )
    : [];

  function onMove(event: React.PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const localX = ((event.clientX - rect.left) / rect.width) * W;
    const clamped = Math.min(W - PAD.right, Math.max(PAD.left, localX));
    const raw = start + ((clamped - PAD.left) / plotW) * (now - start);
    // Snap the guide to the nearest recorded day so the crosshair always
    // passes through real data instead of floating between samples.
    let snapped = raw;
    let distance = Number.POSITIVE_INFINITY;
    for (const entry of prepared) {
      for (const point of entry.points) {
        const candidate = Math.abs(point.t - raw);
        if (candidate < distance) {
          distance = candidate;
          snapped = point.t;
        }
      }
    }
    setHover({ t: snapped, x: x(snapped) });
  }

  const tooltipWidth = 162;
  const tooltipHeight = 30 + hoverValues.length * 17;
  const tooltipLeft = hover
    ? Math.min(W - tooltipWidth - 8, Math.max(8, hover.x - tooltipWidth / 2))
    : 0;
  const hitY = hoverValues.length
    ? Math.min(...hoverValues.map((entry) => y(entry.point.rating)))
    : PAD.top;
  let tooltipTop = hitY - tooltipHeight - 14;
  if (tooltipTop < 6) {
    tooltipTop = Math.min(H - tooltipHeight - 6, hitY + 14);
  }

  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold">Rating history</h2>
          <p className="mt-0.5 text-[11px] text-[var(--muted)]">
            Move across the graph to inspect points. Click a label to hide its line.
          </p>
        </div>
        <div className="inline-flex overflow-hidden rounded-lg border border-[var(--line)]">
          {RANGES.map((range) => (
            <button
              key={range.months}
              aria-pressed={months === range.months}
              onClick={() => {
                setMonths(range.months);
                setHover(null);
              }}
              className={`px-2.5 py-1 text-[11px] font-medium ${
                months === range.months
                  ? "bg-[var(--accent)] text-white"
                  : "text-[var(--muted)] hover:bg-[var(--panel-2)] hover:text-[var(--text)]"
              }`}
            >
              {range.label}
            </button>
          ))}
        </div>
      </div>

      <div ref={chartRef} className="relative px-3 pb-2 pt-2 sm:px-4">
        {prepared.length === 0 ? (
          <div
            className="flex items-center justify-center text-sm text-[var(--muted)]"
            style={{ height: H }}
          >
            Play a rated game or solve a rated puzzle to start the graph.
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            className="block w-full touch-none cursor-crosshair"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
            role="img"
            aria-label="Rating history chart"
          >
            {yTicks.map((tick) => (
              <g key={`y-${tick}`}>
                <line
                  x1={PAD.left}
                  x2={W - PAD.right}
                  y1={y(tick)}
                  y2={y(tick)}
                  stroke="var(--line)"
                  strokeWidth={1}
                  strokeDasharray="3 4"
                  opacity={0.8}
                />
                <text
                  x={PAD.left - 10}
                  y={y(tick) + 3.5}
                  textAnchor="end"
                  fontSize={11}
                  fill="var(--muted)"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {tick}
                </text>
              </g>
            ))}

            {xTicks.map((tick, index) => (
              <g key={`x-${tick}-${index}`}>
                <line
                  x1={x(tick)}
                  x2={x(tick)}
                  y1={PAD.top}
                  y2={H - PAD.bottom}
                  stroke="var(--line)"
                  strokeWidth={1}
                  strokeDasharray="2 5"
                  opacity={0.55}
                />
                <text
                  x={x(tick)}
                  y={H - 10}
                  textAnchor={
                    index === 0 ? "start" : index === xTickCount - 1 ? "end" : "middle"
                  }
                  fontSize={11}
                  fill="var(--muted)"
                >
                  {monthDay(tick)}
                </text>
              </g>
            ))}

            {prepared.map((entry) => {
              const path = entry.points
                .map(
                  (point, index) =>
                    `${index === 0 ? "M" : "L"} ${x(point.t).toFixed(2)} ${y(point.rating).toFixed(2)}`,
                )
                .join(" ");
              const last = entry.points[entry.points.length - 1];
              const dimmed = focus !== null && focus !== entry.category;
              return (
                <g
                  key={entry.category}
                  opacity={dimmed ? 0.3 : 1}
                >
                  <path
                    d={path}
                    fill="none"
                    stroke={entry.color}
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {entry.points.length <= 20 &&
                    entry.points.slice(0, -1).map((point, index) => (
                      <circle
                        key={`${entry.category}-${index}`}
                        cx={x(point.t)}
                        cy={y(point.rating)}
                        r={2}
                        fill={entry.color}
                        opacity={0.75}
                      />
                    ))}
                  <circle
                    cx={x(last.t)}
                    cy={y(last.rating)}
                    r={6}
                    fill={entry.color}
                    opacity={0.12}
                  />
                  <circle
                    cx={x(last.t)}
                    cy={y(last.rating)}
                    r={3.2}
                    fill={entry.color}
                    stroke="var(--panel)"
                    strokeWidth={1.5}
                  />
                </g>
              );
            })}

            {hover && (
              <>
                <line
                  x1={hover.x}
                  x2={hover.x}
                  y1={PAD.top}
                  y2={H - PAD.bottom}
                  stroke="var(--muted)"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  opacity={0.55}
                />
                {hoverValues.map((entry) => (
                  <g key={`hover-${entry.category}`}>
                    <circle
                      cx={x(entry.point.t)}
                      cy={y(entry.point.rating)}
                      r={6.2}
                      fill={entry.color}
                      opacity={0.18}
                    />
                    <circle
                      cx={x(entry.point.t)}
                      cy={y(entry.point.rating)}
                      r={4}
                      fill={entry.color}
                      stroke="var(--panel)"
                      strokeWidth={2}
                    />
                  </g>
                ))}
              </>
            )}
          </svg>
        )}

        {hover && hoverValues.length > 0 && (
          <div
            className="pointer-events-none absolute z-10 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1.5 shadow-lg"
            style={{ left: tooltipLeft, top: tooltipTop, width: tooltipWidth }}
          >
            <p className="mb-1 border-b border-[var(--line)] pb-1 text-[10px] font-medium uppercase tracking-wider text-[var(--muted)]">
              {monthDay(hover.t)}
            </p>
            {hoverValues
              .slice()
              .sort((a, b) => b.point.rating - a.point.rating)
              .map((entry) => {
                const previous = entry.pointIndex > 0 ? entry.points[entry.pointIndex - 1] : null;
                const delta = previous ? entry.point.rating - previous.rating : null;
                return (
                  <p key={entry.category} className="flex items-center gap-2 py-0.5 text-[11px]">
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ background: entry.color }}
                    />
                    <span className="flex-1 truncate text-[var(--muted)]">
                      {valueLabel(entry.category)}
                    </span>
                    {delta !== null && delta !== 0 && (
                      <span
                        className="font-mono text-[10px] font-medium"
                        style={{ color: delta > 0 ? "#4d7d1c" : "#a13830" }}
                      >
                        {delta > 0 ? "+" : "−"}
                        {Math.abs(delta)}
                      </span>
                    )}
                    <span className="w-8 text-right font-semibold tabular-nums">
                      {entry.point.rating}
                    </span>
                  </p>
                );
              })}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-t border-[var(--line)] px-4 py-3">
        {series.map((entry) => {
          const latest = entry.points[entry.points.length - 1]?.rating;
          const active = !hidden.includes(entry.category);
          const hasData = entry.points.length > 0;
          return (
            <button
              key={entry.category}
              disabled={!hasData}
              onMouseEnter={() => hasData && setFocus(entry.category)}
              onMouseLeave={() => setFocus(null)}
              onFocus={() => hasData && setFocus(entry.category)}
              onBlur={() => setFocus(null)}
              onClick={() =>
                setHidden((current) =>
                  current.includes(entry.category)
                    ? current.filter((category) => category !== entry.category)
                    : [...current, entry.category],
                )
              }
              title={hasData ? `Toggle ${entry.label}` : "No rated games yet"}
              className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] disabled:cursor-not-allowed"
              style={{
                borderColor: active && hasData ? entry.color : "var(--line)",
                color: active && hasData ? "var(--text)" : "var(--muted)",
                opacity: hasData ? (active ? 1 : 0.65) : 0.45,
              }}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: entry.color }} />
              {entry.label}
              {hasData && latest !== undefined && (
                <span className="ml-0.5 font-mono text-[10px] tabular-nums text-[var(--muted)]">
                  {latest}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
