import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  Treemap,
  BarChart,
  Bar,
  Cell,
  LineChart,
  Line,
} from 'recharts';
import { money, colors, providerColor } from '../../utils/analytics.js';

const axisMoney = (v) => `$${Math.round(v / 100).toLocaleString('en-US')}`;
const axisTick = { fill: 'var(--analytics-ink)', fontSize: 10 };
const tooltip = {
  formatter: (value) => money(value),
  contentStyle: {
    background: 'var(--analytics-panel)',
    color: 'var(--analytics-ink)',
    border: '1px solid var(--analytics-line)',
    fontSize: 11,
  },
};
export function SpendTrend({ trends, cumulative = false }) {
  return (
    <div
      className="analytics-chart"
      role="img"
      aria-label={
        cumulative
          ? 'Cumulative observed USD expenditure; missing dates are gaps'
          : 'Stacked expenditure by UTC period; missing series are gaps'
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={trends.points}
          margin={{ top: 12, right: 12, bottom: 8, left: 10 }}
        >
          <CartesianGrid stroke="var(--analytics-line)" vertical={false} />
          <XAxis
            tick={axisTick}
            dataKey="date"
            tickFormatter={(v) => v.slice(5)}
            minTickGap={40}
          />
          <YAxis tick={axisTick} tickFormatter={axisMoney} width={72} />
          <Tooltip {...tooltip} />
          <Legend />
          {cumulative ? (
            <Area
              name="Cumulative observed"
              dataKey="cumulativeAmountMinor"
              stroke="#087f70"
              fill="#a6e8cb"
              connectNulls={false}
              isAnimationActive={false}
            />
          ) : (
            trends.series.map((s, i) => (
              <Area
                key={s.id}
                name={s.label}
                dataKey={s.id}
                stackId="spend"
                stroke={providerColor(s.label, i)}
                fill={providerColor(s.label, i)}
                fillOpacity={0.7}
                connectNulls={false}
                isAnimationActive={false}
              />
            ))
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
function Tile({ x, y, width, height, index, label, amountMinor }) {
  if (!label || width < 1 || height < 1) return null;
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        fill={providerColor(label, index)}
        stroke="var(--analytics-panel)"
        strokeWidth={3}
      />
      {width > 65 && height > 38 && (
        <text
          x={x + 12}
          y={y + 24}
          fill={
            ['#77c8ab', '#85938c', '#bdccbf'].includes(
              providerColor(label, index),
            )
              ? '#12282c'
              : 'white'
          }
          fontSize={12}
        >
          {label.length > 16 ? `${label.slice(0, 14)}…` : label}
        </text>
      )}
      {width > 100 && height > 65 && (
        <text
          x={x + 12}
          y={y + height - 16}
          fill={
            ['#77c8ab', '#85938c', '#bdccbf'].includes(
              providerColor(label, index),
            )
              ? '#12282c'
              : 'white'
          }
          fontFamily="monospace"
          fontSize={12}
        >
          {money(amountMinor)}
        </text>
      )}
    </g>
  );
}
export function Allocation({ items, onDrill }) {
  return (
    <div
      className="analytics-chart"
      role="img"
      aria-label="Allocation treemap; keyboard drilldown controls follow in the ranked list"
    >
      <ResponsiveContainer width="100%" height="100%">
        <Treemap
          data={items.filter((r) => r.amountMinor > 0)}
          dataKey="amountMinor"
          nameKey="label"
          aspectRatio={1.5}
          content={<Tile />}
          isAnimationActive={false}
          onClick={(item) => {
            if (item?.label) onDrill(item);
          }}
        >
          <Tooltip {...tooltip} />
        </Treemap>
      </ResponsiveContainer>
    </div>
  );
}
export function RankedBars({ items, onDrill }) {
  return (
    <div className="h-52" role="img" aria-label="Ranked service expenditure">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={items}
          layout="vertical"
          margin={{ left: 10, right: 20 }}
        >
          <XAxis tick={axisTick} type="number" tickFormatter={axisMoney} />
          <YAxis type="category" dataKey="label" width={110} tick={axisTick} />
          <Tooltip {...tooltip} />
          <Bar
            dataKey="amountMinor"
            name="Observed USD"
            onClick={(row) => onDrill(row.payload || row)}
            isAnimationActive={false}
          >
            {items.map((row, i) => (
              <Cell
                key={
                  row.isOther
                    ? 'aggregate:other'
                    : `group:${row.key ?? 'unallocated'}`
                }
                fill={colors[i % colors.length]}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
export function Waterfall({ comparison }) {
  if (!comparison.available)
    return <p className="text-xs opacity-70">{comparison.reason}</p>;
  const points = comparison.waterfall.map((r) => ({
    ...r,
    base: Math.min(r.fromAmountMinor, r.toAmountMinor),
    span: Math.abs(r.toAmountMinor - r.fromAmountMinor),
  }));
  return (
    <>
      <div
        className="h-72"
        role="img"
        aria-label="Variance bridge from previous to selected period"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={points} layout="vertical" margin={{ right: 15 }}>
            <XAxis tick={axisTick} type="number" tickFormatter={axisMoney} />
            <YAxis
              type="category"
              dataKey="label"
              width={105}
              tick={axisTick}
            />
            <Tooltip
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <div className="analytics-tooltip">
                    {payload[0].payload.label}:{' '}
                    {money(payload[0].payload.amountMinor)}
                  </div>
                ) : null
              }
            />
            <Bar
              dataKey="base"
              stackId="variance"
              fill="transparent"
              isAnimationActive={false}
            />
            <Bar dataKey="span" stackId="variance" isAnimationActive={false}>
              {points.map((r, i) => (
                <Cell
                  key={i}
                  fill={
                    r.kind !== 'change'
                      ? '#526d78'
                      : r.amountMinor >= 0
                        ? '#b85c4b'
                        : '#087f70'
                  }
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="text-[11px] opacity-70">
        Net change {money(comparison.netChangeMinor)}. Bridge reconciles to
        selected total. Associations do not establish root causes.
      </p>
    </>
  );
}
export function Heatmap({ days, onDate }) {
  const highest = Math.max(1, ...days.map((d) => d.amountMinor || 0));
  const offset = (new Date(`${days[0]?.date}T00:00:00Z`).getUTCDay() + 6) % 7;
  return (
    <>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] opacity-70">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((v, i) => (
          <span key={i}>{v}</span>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-1">
        {Array.from({ length: offset }, (_, i) => (
          <span key={`blank${i}`} />
        ))}
        {days.map((day) => (
          <button
            key={day.date}
            className={`analytics-day ${!day.observed ? 'analytics-day-missing' : ''}`}
            style={
              day.observed
                ? {
                    backgroundColor: `color-mix(in srgb, #087f70 ${20 + (80 * day.amountMinor) / highest}%, var(--analytics-panel))`,
                    color:
                      day.amountMinor / highest > 0.5
                        ? '#fff'
                        : 'var(--analytics-ink)',
                    textShadow: 'none',
                  }
                : {}
            }
            aria-label={`${day.date}: ${day.observed ? money(day.amountMinor) : 'No observations'}${day.isCurrentDay ? ', current day may be partial' : ''}`}
            title={`${day.date} · ${day.observed ? money(day.amountMinor) : 'No observations'}`}
            onClick={() => onDate(day.date)}
          >
            {day.date.slice(8)}
            {!day.observed && <span className="sr-only">Missing</span>}
          </button>
        ))}
      </div>
      <p className="mt-3 text-[11px] opacity-70">
        Gray × = no observations. Observed $0.00 has a pale green cell. Select a
        UTC day to investigate.
      </p>
    </>
  );
}
export function ForecastChart({ forecast }) {
  return (
    <div
      className="analytics-chart"
      role="img"
      aria-label="Actual cumulative expenditure and dashed month-end forecast"
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={forecast.points}
          margin={{ left: 10, right: 15, top: 12 }}
        >
          <CartesianGrid stroke="var(--analytics-line)" vertical={false} />
          <XAxis
            tick={axisTick}
            dataKey="date"
            tickFormatter={(v) => v.slice(5)}
            minTickGap={35}
          />
          <YAxis tick={axisTick} tickFormatter={axisMoney} width={75} />
          <Tooltip {...tooltip} />
          <Legend />
          <Line
            name="Observed MTD (today may be partial)"
            dataKey="actualCumulativeAmountMinor"
            stroke="#087f70"
            strokeWidth={2}
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
          <Line
            name="Projected MTD estimate"
            dataKey="projectedCumulativeAmountMinor"
            stroke="#729fb0"
            strokeWidth={2}
            strokeDasharray="6 4"
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
