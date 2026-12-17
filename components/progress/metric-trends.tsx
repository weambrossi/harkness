"use client";

import { useState } from "react";
import { Panel } from "@/components/shell/page-container";
import { METRIC_LABELS, type Metric } from "@/lib/scoring/metrics";
import type { TrendPoint } from "@/lib/scoring/strength";
import { cn } from "@/lib/utils";

const METRICS: Metric[] = ["accuracy", "coverage", "resolving", "clarity"];
const W = 280;
const H = 120;
const PAD = { l: 28, r: 10, t: 10, b: 18 };

function dateLabel(at: number) {
  return new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/**
 * One small single-series chart per metric (small multiples on a shared 0–100
 * scale): 2px ink line, 8px markers, recessive grid, crosshair tooltip on hover.
 */
function Sparkline({ metric, points }: { metric: Metric; points: TrendPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const x = (i: number) => (points.length === 1 ? PAD.l + (W - PAD.l - PAD.r) / 2 : PAD.l + (i * (W - PAD.l - PAD.r)) / (points.length - 1));
  const y = (v: number) => PAD.t + (1 - v / 100) * (H - PAD.t - PAD.b);
  const last = points.at(-1);
  const active = hover != null ? points[hover] : null;

  return (
    <div className="flex flex-col gap-1 px-4 py-3">
      <div className="flex items-baseline justify-between">
        <p className="font-medium">{METRIC_LABELS[metric].label}</p>
        <p className="text-h3 tabular-nums">{active ? active.value : last?.value ?? "—"}</p>
      </div>
      <p className="h-5 text-small text-ink-muted">{active ? dateLabel(active.at) : points.length ? "Latest" : "Not scored yet"}</p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full overflow-visible"
        role="img"
        aria-label={`${METRIC_LABELS[metric].label} over ${points.length} sessions`}
        onMouseLeave={() => setHover(null)}
      >
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={1} />
            <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end" fontSize={10} fill="var(--ink-faint)">
              {v}
            </text>
          </g>
        ))}
        {points.length > 1 && (
          <polyline
            points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")}
            fill="none"
            stroke="var(--ink)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} stroke="var(--ink-faint)" strokeWidth={1} />}
        {points.map((p, i) => (
          <g key={p.sessionId}>
            <circle cx={x(i)} cy={y(p.value)} r={4} fill="var(--ink)" stroke="var(--panel)" strokeWidth={2} />
            {/* Hit target bigger than the mark */}
            <rect
              x={x(i) - (W - PAD.l - PAD.r) / Math.max(points.length, 1) / 2}
              y={0}
              width={(W - PAD.l - PAD.r) / Math.max(points.length, 1)}
              height={H}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
            >
              <title>{`${dateLabel(p.at)}: ${p.value}`}</title>
            </rect>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function MetricTrends({ trends }: { trends: Record<Metric, TrendPoint[]> }) {
  const [table, setTable] = useState(false);
  const sessions = [...new Map(METRICS.flatMap((m) => trends[m]).map((p) => [p.sessionId, p.at])).entries()].sort((a, b) => a[1] - b[1]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-end">
        <button type="button" onClick={() => setTable((t) => !t)} className="hl hl-swipe text-small font-medium">
          {table ? "Show charts" : "Show as table"}
        </button>
      </div>
      {table ? (
        <Panel className="overflow-x-auto">
          <table className="w-full text-small">
            <thead>
              <tr className="border-b border-line text-left text-ink-muted">
                <th className="px-4 py-2 font-medium">Session</th>
                {METRICS.map((m) => (
                  <th key={m} className="px-4 py-2 text-right font-medium">
                    {METRIC_LABELS[m].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sessions.map(([id, at]) => (
                <tr key={id} className="border-b border-line last:border-0">
                  <td className="px-4 py-2">{dateLabel(at)}</td>
                  {METRICS.map((m) => (
                    <td key={m} className="px-4 py-2 text-right tabular-nums">
                      {trends[m].find((p) => p.sessionId === id)?.value ?? "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      ) : (
        <Panel
          className={cn(
            "grid [&>*]:border-line",
            // Phones: one column, a line between each. Wider: the 2 × 2 grid.
            "max-sm:[&>*:not(:last-child)]:border-b",
            "sm:grid-cols-2 sm:[&>*:nth-child(odd)]:border-r sm:[&>*:nth-child(-n+2)]:border-b",
          )}
        >
          {METRICS.map((m) => (
            <Sparkline key={m} metric={m} points={trends[m]} />
          ))}
        </Panel>
      )}
    </div>
  );
}
