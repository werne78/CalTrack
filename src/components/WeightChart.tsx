import type { WeightTrendPoint } from '../domain/types';

interface WeightChartProps {
  points: WeightTrendPoint[];
}

export function WeightChart({ points }: WeightChartProps) {
  if (points.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
        Noch keine Gewichtseinträge vorhanden. Trage deinen ersten Wert ein, um die Trendkurve zu
        sehen.
      </div>
    );
  }

  const width = 360;
  const height = 190;
  const padLeft = 42;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allValues = points.flatMap((p) => [p.weightKg, p.rollingAvg7d]);
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const spread = Math.max(1, rawMax - rawMin);
  const minY = Math.floor((rawMin - spread * 0.15) * 10) / 10;
  const maxY = Math.ceil((rawMax + spread * 0.15) * 10) / 10;
  const rangeY = Math.max(0.5, maxY - minY);

  const xFor = (idx: number): number => {
    if (points.length === 1) return padLeft + plotW / 2;
    return padLeft + (idx / (points.length - 1)) * plotW;
  };

  const yFor = (val: number): number => {
    return padTop + ((maxY - val) / rangeY) * plotH;
  };

  const rawLinePoints = points.map((p, idx) => `${xFor(idx).toFixed(1)},${yFor(p.weightKg).toFixed(1)}`).join(' ');
  const trendLinePoints = points
    .map((p, idx) => `${xFor(idx).toFixed(1)},${yFor(p.rollingAvg7d).toFixed(1)}`)
    .join(' ');

  const midY = (minY + maxY) / 2;
  const yTicks = [maxY, midY, minY];

  const firstDate = points[0]!.date.slice(5);
  const lastDate = points[points.length - 1]!.date.slice(5);
  const midDate = points.length > 2 ? points[Math.floor(points.length / 2)]!.date.slice(5) : null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-sm">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          Gewichtsverlauf &amp; 7-Tage-Trend
        </h3>
        <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-slate-400" />
            Messwert
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-0.5 w-3 bg-emerald-600 dark:bg-emerald-400" />
            7-Tage-Trend
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="Gewichtsverlauf mit 7-Tage-Trendkurve"
      >
        {yTicks.map((tick, i) => {
          const y = yFor(tick);
          return (
            <g key={i}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px]"
              >
                {tick.toFixed(1)}
              </text>
            </g>
          );
        })}

        {points.length > 1 && (
          <polyline
            fill="none"
            className="stroke-slate-400 dark:stroke-slate-500"
            strokeWidth="1.5"
            strokeLinejoin="round"
            points={rawLinePoints}
          />
        )}

        {points.length > 1 && (
          <polyline
            fill="none"
            className="stroke-emerald-600 dark:stroke-emerald-400"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={trendLinePoints}
          />
        )}

        {points.map((p, idx) => (
          <circle
            key={p.id}
            cx={xFor(idx)}
            cy={yFor(p.weightKg)}
            r={points.length > 20 ? 2.5 : 3.5}
            className="fill-slate-500 dark:fill-slate-300 stroke-white dark:stroke-slate-900"
            strokeWidth="1"
          >
            <title>{`${p.date}: ${p.weightKg} kg (7T-Trend: ${p.rollingAvg7d} kg)`}</title>
          </circle>
        ))}

        <text
          x={padLeft}
          y={height - 6}
          textAnchor="start"
          className="fill-slate-400 dark:fill-slate-500 text-[10px]"
        >
          {firstDate}
        </text>
        {midDate && (
          <text
            x={padLeft + plotW / 2}
            y={height - 6}
            textAnchor="middle"
            className="fill-slate-400 dark:fill-slate-500 text-[10px]"
          >
            {midDate}
          </text>
        )}
        {points.length > 1 && (
          <text
            x={width - padRight}
            y={height - 6}
            textAnchor="end"
            className="fill-slate-400 dark:fill-slate-500 text-[10px]"
          >
            {lastDate}
          </text>
        )}
      </svg>
    </div>
  );
}
