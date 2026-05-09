import type {
  GeneratedDashboardChartSeries,
  GeneratedDashboardValue,
} from '../../services/chat.service';

const SERIES_COLORS = [
  '#4F7CFF',
  '#10B981',
  '#F59E0B',
  '#F97316',
  '#EF4444',
  '#8B5CF6',
  '#06B6D4',
  '#EC4899',
];

export function isNumber(value: GeneratedDashboardValue | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function toLabel(value: GeneratedDashboardValue | undefined): string {
  if (Array.isArray(value)) {
    return value.map((item) => toLabel(item)).join(', ');
  }

  if (value === null || value === undefined) return 'Sem valor';
  if (typeof value === 'boolean') return value ? 'Sim' : 'Nao';
  return String(value);
}

export function formatGeneratedValue(
  value: GeneratedDashboardValue | undefined,
  format?: string,
): string {
  if (Array.isArray(value)) {
    return value.map((item) => formatGeneratedValue(item, format)).join(', ');
  }

  if (value === null || value === undefined) return 'Sem valor';

  if (typeof value === 'number') {
    if (format === 'percent') {
      return new Intl.NumberFormat('pt-BR', {
        style: 'percent',
        maximumFractionDigits: 1,
      }).format(value);
    }

    if (format === 'currency' || format === 'brl') {
      return new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
        maximumFractionDigits: 2,
      }).format(value);
    }

    return new Intl.NumberFormat('pt-BR', {
      maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
    }).format(value);
  }

  if (typeof value === 'boolean') return value ? 'Sim' : 'Nao';
  return String(value);
}

export function formatDelta(value: number): string {
  const number = new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: Math.abs(value) >= 10 ? 0 : 1,
    signDisplay: 'always',
  }).format(value);

  return `${number}%`;
}

export function getSeriesColor(
  series: Pick<GeneratedDashboardChartSeries, 'key' | 'color'>,
  index: number,
): string {
  return series.color ?? SERIES_COLORS[index % SERIES_COLORS.length];
}

export function getCategoryColor(index: number): string {
  return SERIES_COLORS[index % SERIES_COLORS.length];
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

