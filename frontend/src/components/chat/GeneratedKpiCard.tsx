import { TrendingDown, TrendingUp, Minus } from 'lucide-react';
import type { GeneratedDashboardKpiBlock } from '../../services/chat.service';
import { formatDelta, formatGeneratedValue } from './GeneratedVisualization.shared';
import './GeneratedKpiCard.css';

type GeneratedKpiCardProps = {
  block: GeneratedDashboardKpiBlock;
};

export function GeneratedKpiCard({ block }: GeneratedKpiCardProps) {
  const render = block.render;
  if (!render) return null;

  const trendIcon =
    render.trend?.direction === 'up' ? (
      <TrendingUp size={14} />
    ) : render.trend?.direction === 'down' ? (
      <TrendingDown size={14} />
    ) : (
      <Minus size={14} />
    );

  return (
    <article className="generated-kpi-card">
      <span className="generated-kpi-label">{block.title ?? render.metric.label}</span>
      <strong className="generated-kpi-value">
        {formatGeneratedValue(render.value, render.metric.format)}
      </strong>
      {render.comparisonLabel || render.trend ? (
        <div className={`generated-kpi-trend direction-${render.trend?.direction ?? 'flat'}`}>
          {trendIcon}
          <span>
            {render.trend?.value !== undefined ? formatDelta(render.trend.value) : 'Sem variacao'}
          </span>
          {render.comparisonLabel ? <small>{render.comparisonLabel}</small> : null}
        </div>
      ) : null}
    </article>
  );
}
