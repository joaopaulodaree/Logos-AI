import { useState } from 'react';
import type {
  GeneratedDashboardChartBlock,
  GeneratedDashboardFilter,
  GeneratedDashboardValue,
} from '../../services/chat.service';
import { DashboardFilterBar, type DashboardFilterState } from './DashboardFilterBar';
import {
  clamp,
  formatGeneratedValue,
  getCategoryColor,
  getSeriesColor,
  isNumber,
  toLabel,
} from './GeneratedVisualization.shared';
import './GeneratedChartCard.css';

type GeneratedChartCardProps = {
  block: GeneratedDashboardChartBlock;
};

type TooltipState = {
  x: number;
  y: number;
  label: string;
  value: string;
} | null;

function valueKey(value: GeneratedDashboardValue) {
  return Array.isArray(value) ? value.join('|') : String(value ?? '');
}

function applyFilters(
  rows: Array<Record<string, GeneratedDashboardValue>>,
  filters: GeneratedDashboardFilter[] | undefined,
  selected: DashboardFilterState,
) {
  return rows.filter((row) =>
    (filters ?? []).every((filter) => {
      const active = selected[filter.id];
      if (!active || active.length === 0) return true;
      return active.includes(valueKey(row[filter.column] ?? null));
    })
  );
}

export function GeneratedChartCard({ block }: GeneratedChartCardProps) {
  const render = block.render;
  const [hiddenSeries, setHiddenSeries] = useState<Record<string, boolean>>({});
  const [tooltip, setTooltip] = useState<TooltipState>(null);
  const [filters, setFilters] = useState<DashboardFilterState>({});

  if (!render) return null;

  const filteredData = applyFilters(render.data, render.filters, filters);
  const visibleSeries = render.series.filter((series) => !hiddenSeries[series.key]);
  const maxValue = Math.max(
    1,
    ...filteredData.flatMap((row) =>
      visibleSeries.map((series) =>
        isNumber(row[series.key]) ? (row[series.key] as number) : 0
      )
    ),
  );

  const showLegend = render.series.length > 1;
  const chartType = render.chartType;

  return (
    <section className="generated-chart-card">
      <header className="generated-chart-card-header">
        <div>
          <h4>{block.title ?? `${render.yAxis?.label ?? ''} por ${render.xAxis.label}`}</h4>
          {block.description ? <p>{block.description}</p> : null}
        </div>
      </header>

      <DashboardFilterBar
        filters={render.filters ?? []}
        value={filters}
        onChange={setFilters}
      />

      {showLegend ? (
        <div className="generated-chart-legend">
          {render.series.map((series, index) => (
            <button
              key={series.key}
              type="button"
              className={`generated-chart-legend-item ${hiddenSeries[series.key] ? 'muted' : ''}`}
              onClick={() =>
                setHiddenSeries((current) => ({
                  ...current,
                  [series.key]: !current[series.key],
                }))
              }
            >
              <span
                className="generated-chart-legend-swatch"
                style={{ background: getSeriesColor(series, index) }}
              />
              {series.label}
            </button>
          ))}
        </div>
      ) : null}

      {filteredData.length === 0 || visibleSeries.length === 0 ? (
        <div className="generated-chart-empty">
          {render.emptyState ?? 'Nao ha dados suficientes para esse grafico.'}
        </div>
      ) : (
        <div className="generated-chart-stage">
          {(chartType === 'pie' || chartType === 'donut') ? (
            <PieChartView
              block={block}
              data={filteredData}
              onHover={setTooltip}
              donut={chartType === 'donut'}
            />
          ) : (
            <CartesianChartView
              block={block}
              data={filteredData}
              maxValue={maxValue}
              onHover={setTooltip}
            />
          )}

          {tooltip ? (
            <div
              className="generated-chart-tooltip"
              style={{ left: tooltip.x, top: tooltip.y }}
            >
              <strong>{tooltip.label}</strong>
              <span>{tooltip.value}</span>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

function CartesianChartView({
  block,
  data,
  maxValue,
  onHover,
}: {
  block: GeneratedDashboardChartBlock;
  data: Array<Record<string, GeneratedDashboardValue>>;
  maxValue: number;
  onHover: (tooltip: TooltipState) => void;
}) {
  const render = block.render!;
  const width = 640;
  const height = 280;
  const padding = 24;
  const innerWidth = width - padding * 2;
  const innerHeight = height - padding * 2;
  const step = Math.max(innerWidth / Math.max(data.length, 1), 48);
  const primarySeries = render.series[0]!;

  if (render.chartType === 'scatter') {
    return (
      <svg className="generated-chart-svg" viewBox={`0 0 ${width} ${height}`} role="img">
        {data.map((row, index) => {
          const xValue = row[render.xAxis.key];
          const yValue = row[primarySeries.key];
          if (!isNumber(xValue) || !isNumber(yValue)) return null;
          const cx = padding + clamp((xValue / maxValue) * innerWidth, 0, innerWidth);
          const cy = padding + innerHeight - clamp((yValue / maxValue) * innerHeight, 0, innerHeight);

          return (
            <circle
              key={index}
              cx={cx}
              cy={cy}
              r={5}
              fill={getSeriesColor(primarySeries, index)}
              onMouseMove={() =>
                onHover({
                  x: cx,
                  y: cy - 12,
                  label: `${render.xAxis.label}: ${formatGeneratedValue(xValue)}`,
                  value: `${primarySeries.label}: ${formatGeneratedValue(yValue)}`,
                })
              }
              onMouseLeave={() => onHover(null)}
            />
          );
        })}
      </svg>
    );
  }

  const points = data.map((row, index) => {
    const rawValue = row[primarySeries.key];
    const numericValue = isNumber(rawValue) ? rawValue : 0;
    const x = padding + step * index + step / 2;
    const y = padding + innerHeight - (numericValue / maxValue) * innerHeight;
    return {
      label: toLabel(row[render.xAxis.key]),
      value: numericValue,
      x,
      y,
    };
  });

  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');
  const areaPath = `${path} L ${points[points.length - 1]?.x ?? padding} ${padding + innerHeight} L ${points[0]?.x ?? padding} ${padding + innerHeight} Z`;
  const barWidth = Math.min(40, step * 0.6);

  return (
    <svg className="generated-chart-svg" viewBox={`0 0 ${width} ${height}`} role="img">
      {render.chartType === 'area' ? (
        <path d={areaPath} className="generated-chart-area" />
      ) : null}

      {(render.chartType === 'line' || render.chartType === 'area' || render.chartType === 'combo') ? (
        <path d={path} className="generated-chart-line" />
      ) : null}

      {(render.chartType === 'bar' || render.chartType === 'combo') &&
        points.map((point, index) => (
          <rect
            key={index}
            x={point.x - barWidth / 2}
            y={point.y}
            width={barWidth}
            height={padding + innerHeight - point.y}
            rx={8}
            fill={getSeriesColor(primarySeries, index)}
            onMouseMove={() =>
              onHover({
                x: point.x,
                y: point.y - 12,
                label: point.label,
                value: formatGeneratedValue(point.value, primarySeries.format),
              })
            }
            onMouseLeave={() => onHover(null)}
          />
        ))}

      {(render.chartType === 'line' || render.chartType === 'area') &&
        points.map((point, index) => (
          <circle
            key={index}
            cx={point.x}
            cy={point.y}
            r={5}
            className="generated-chart-point"
            onMouseMove={() =>
              onHover({
                x: point.x,
                y: point.y - 12,
                label: point.label,
                value: formatGeneratedValue(point.value, primarySeries.format),
              })
            }
            onMouseLeave={() => onHover(null)}
          />
        ))}

      {points.map((point, index) => (
        <text
          key={`label-${index}`}
          x={point.x}
          y={height - 8}
          textAnchor="middle"
          className="generated-chart-axis-label"
        >
          {point.label}
        </text>
      ))}
    </svg>
  );
}

function PieChartView({
  block,
  data,
  onHover,
  donut,
}: {
  block: GeneratedDashboardChartBlock;
  data: Array<Record<string, GeneratedDashboardValue>>;
  onHover: (tooltip: TooltipState) => void;
  donut: boolean;
}) {
  const render = block.render!;
  const primarySeries = render.series[0]!;
  const total = data.reduce((sum, row) => {
    const value = row[primarySeries.key];
    return sum + (isNumber(value) ? value : 0);
  }, 0);
  let angle = -Math.PI / 2;
  const radius = 92;
  const centerX = 160;
  const centerY = 140;

  return (
    <svg className="generated-chart-svg pie" viewBox="0 0 320 280" role="img">
      {data.map((row, index) => {
        const value = row[primarySeries.key];
        if (!isNumber(value) || total <= 0) return null;
        const slice = (value / total) * Math.PI * 2;
        const startAngle = angle;
        const endAngle = angle + slice;
        angle = endAngle;
        const largeArc = slice > Math.PI ? 1 : 0;
        const x1 = centerX + Math.cos(startAngle) * radius;
        const y1 = centerY + Math.sin(startAngle) * radius;
        const x2 = centerX + Math.cos(endAngle) * radius;
        const y2 = centerY + Math.sin(endAngle) * radius;
        const color = getCategoryColor(index);
        const path = donut
          ? `M ${centerX + Math.cos(startAngle) * 54} ${centerY + Math.sin(startAngle) * 54}
             L ${x1} ${y1}
             A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}
             L ${centerX + Math.cos(endAngle) * 54} ${centerY + Math.sin(endAngle) * 54}
             A 54 54 0 ${largeArc} 0 ${centerX + Math.cos(startAngle) * 54} ${centerY + Math.sin(startAngle) * 54} Z`
          : `M ${centerX} ${centerY} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`;

        return (
          <path
            key={index}
            d={path}
            fill={color}
            onMouseMove={() =>
              onHover({
                x: centerX,
                y: centerY - radius - 12,
                label: toLabel(row[render.xAxis.key]),
                value: formatGeneratedValue(value, primarySeries.format),
              })
            }
            onMouseLeave={() => onHover(null)}
          />
        );
      })}
    </svg>
  );
}
