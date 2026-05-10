import type { ToolExecutionContext } from '../tools/index.js';
import { generatedDashboardToolResultSchema } from '../tools/generate-dashboard.schema.js';
import { resolveDatasetFromChatContext } from './dataset-context.service.js';
import type {
  DatasetColumnProfile,
  DatasetRow,
  DatasetValue,
  StructuredDataset,
} from './dataset-processing.service.js';
import type { GeneratedDashboardToolResult } from './generated-dashboard.types.js';

export type GenerateDashboardInput = {
  userRequest: string;
  targetAttachmentId?: string;
  targetMessageId?: string;
};

type DashboardIntent = {
  wantsDashboard: boolean;
  wantsChart: boolean;
  wantsTable: boolean;
  wantsMultipleArtifacts: boolean;
  chartType: 'bar' | 'line' | 'area' | 'pie' | 'donut' | 'scatter' | 'combo' | null;
  chartTypes: Array<'bar' | 'line' | 'area' | 'pie' | 'donut' | 'scatter' | 'combo'>;
  tableOnly: boolean;
  chartOnly: boolean;
  topN?: number;
  groupByInitialLetter: boolean;
};

type ColumnSelection = {
  dimension?: DatasetColumnProfile;
  metric?: DatasetColumnProfile;
  secondaryMetric?: DatasetColumnProfile;
  scatterMetricX?: DatasetColumnProfile;
  scatterMetricY?: DatasetColumnProfile;
  metricAggregation?: 'sum' | 'count' | 'count_distinct';
  metricLabel?: string;
  metricSourceKey?: string;
  derivedDimension?: {
    key: string;
    label: string;
    transform: 'initial_letter';
    sourceKey: string;
  };
};

type GeneratedArtifactBundle = {
  blocks: GeneratedDashboardToolResult['blocks'];
  message: string;
  summary?: string;
  title?: string;
  status: 'ready' | 'partial' | 'error';
};

export async function runGenerateDashboard(
  input: GenerateDashboardInput,
  context?: ToolExecutionContext
): Promise<GeneratedDashboardToolResult> {
  const datasetResolution = await resolveDatasetFromChatContext({
    chatId: context?.chatId,
    userId: context?.userId,
    messages: context?.messages,
    targetAttachmentId: input.targetAttachmentId || undefined,
    targetMessageId: input.targetMessageId || undefined,
  });

  if (datasetResolution.status === 'needs_clarification') {
    return buildErrorToolResult(datasetResolution.message, {
      code: 'dataset_clarification_required',
      suggestions: datasetResolution.candidates.map((candidate) => candidate.label),
    });
  }

  if (datasetResolution.status !== 'resolved') {
    return buildErrorToolResult(datasetResolution.message, {
      code: 'dataset_not_found',
      suggestions: [
        'Envie um arquivo tabular suportado ou cole uma tabela diretamente na mensagem.',
      ],
    });
  }

  const { resolved } = datasetResolution;
  const effectiveUserRequest = buildEffectiveUserRequest(input.userRequest, context?.messages);
  const plan = buildArtifactsFromDataset(effectiveUserRequest, resolved.dataset);

  const result: GeneratedDashboardToolResult = {
    kind: 'generated_dashboard_artifacts',
    version: '1',
    status: plan.status,
    message: plan.message,
    title: plan.title,
    summary: plan.summary,
    dataset: {
      id: resolved.attachmentId ?? resolved.messageId,
      sourceType:
        resolved.origin === 'conversation_history'
          ? 'conversation_context'
          : resolved.dataset.sourceType,
      attachmentId: resolved.attachmentId,
      attachmentName: resolved.attachmentName ?? resolved.dataset.name,
      sheetName: resolved.dataset.sheetName,
      rowCount: resolved.dataset.rowCount,
      columnCount: resolved.dataset.columnCount,
      truncated: resolved.dataset.truncatedRows || resolved.dataset.truncatedColumns,
    },
    layout: {
      mode: 'grid',
      columns: 12,
      gap: 16,
      rowHeight: 120,
    },
    exports: buildTopLevelExports(plan.blocks),
    blocks: plan.blocks,
  };

  return generatedDashboardToolResultSchema.parse(result);
}

function buildEffectiveUserRequest(
  modelToolRequest: string,
  messages?: ToolExecutionContext['messages']
) {
  const latestUserMessage = findLatestUserMessage(messages);
  const originalUserRequest = latestUserMessage
    ? extractPromptTextBeforeInlineData(latestUserMessage.content)
    : '';

  if (!originalUserRequest) return modelToolRequest;
  if (normalizeText(modelToolRequest) === normalizeText(originalUserRequest)) {
    return modelToolRequest;
  }

  return [
    originalUserRequest,
    '',
    'Pedido estruturado pelo modelo:',
    modelToolRequest,
  ].join('\n');
}

function findLatestUserMessage(messages?: ToolExecutionContext['messages']) {
  if (!messages) return undefined;

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role === 'user') return messages[index];
  }

  return undefined;
}

function extractPromptTextBeforeInlineData(content: string) {
  const lines = content.split(/\r?\n/);
  const dataStartIndex = lines.findIndex((line) => isLikelyTabularHeaderLine(line));

  if (dataStartIndex <= 0) return content.trim();

  return lines.slice(0, dataStartIndex).join('\n').trim();
}

function isLikelyTabularHeaderLine(line: string) {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (trimmed.includes('|') && trimmed.split('|').length >= 3) return true;
  if (trimmed.includes('\t') && trimmed.split('\t').length >= 2) return true;
  if (trimmed.includes(',') && trimmed.split(',').length >= 2) return true;
  return false;
}

function buildArtifactsFromDataset(
  userRequest: string,
  dataset: StructuredDataset
): GeneratedArtifactBundle {
  const intent = inferIntent(userRequest);
  const selection = selectColumns(dataset, userRequest);
  const blocks: GeneratedDashboardToolResult['blocks'] = [];
  const errors: string[] = [];

  if (intent.wantsChart || intent.wantsDashboard) {
    if (!selection.dimension || (!selection.metric && selection.metricAggregation !== 'count')) {
      errors.push(
        'Nao encontrei uma dimensao e uma metrica compativeis para montar um grafico confiavel.'
      );
    } else {
      const chartTypes = intent.chartTypes.length > 0 ? intent.chartTypes : [intent.chartType];

      for (const chartType of chartTypes) {
        if (chartType === 'scatter') {
          if (!selection.scatterMetricX || !selection.scatterMetricY) {
            errors.push(
              'Nao encontrei duas metricas numericas para montar o grafico de dispersao pedido.'
            );
          } else {
            blocks.push(
              buildScatterChartBlock(dataset, selection.scatterMetricX, selection.scatterMetricY)
            );
          }
          continue;
        }

        const id =
          chartTypes.length > 1 && chartType
            ? `chart-${chartType}`
            : 'chart-primary';
        blocks.push(buildChartBlock(dataset, selection, chartType, intent, id));
      }
    }
  }

  if (intent.wantsTable || intent.wantsDashboard || (!intent.wantsChart && !intent.wantsTable)) {
    blocks.push(buildTableBlock(dataset, selection, intent, userRequest));
  }

  if (intent.wantsDashboard || (!intent.wantsChart && !intent.wantsTable)) {
    blocks.unshift(...buildKpiBlocks(dataset, selection));
  }

  if (errors.length > 0) {
    blocks.push(buildErrorBlock(errors.join(' ')));
  }

  const nonDashboardBlockIds = blocks
    .filter((block) => block.kind !== 'dashboard')
    .map((block) => block.id);

  if ((intent.wantsDashboard || intent.wantsMultipleArtifacts) && nonDashboardBlockIds.length > 0) {
    blocks.unshift(buildDashboardContainerBlock(nonDashboardBlockIds));
  }

  if (blocks.length === 0) {
    return {
      blocks: [buildErrorBlock('Nao encontrei dados suficientes para montar a visualizacao solicitada.')],
      message: 'Nao foi possivel gerar artefatos a partir do dataset enviado.',
      status: 'error',
      title: buildTitle(intent, dataset),
    };
  }

  const status =
    errors.length > 0 && blocks.some((block) => block.kind !== 'error')
      ? 'partial'
      : errors.length > 0
        ? 'error'
        : 'ready';

  const summary = buildSummary(dataset, blocks, errors);

  return {
    blocks,
    message:
      status === 'ready'
        ? 'Artefatos gerados com sucesso a partir dos dados fornecidos.'
        : status === 'partial'
          ? 'Parte dos artefatos foi gerada, mas alguns pedidos nao puderam ser atendidos integralmente.'
          : 'Nao foi possivel atender ao pedido com os dados disponiveis.',
    summary,
    status,
    title: buildTitle(intent, dataset),
  };
}

function inferIntent(userRequest: string): DashboardIntent {
  const normalized = normalizeText(userRequest);
  const wantsDashboard = /\b(dashboard|painel|kpi|visao geral|visao executiva)\b/.test(normalized);
  const wantsTable = /\b(tabela|table|tabular|grade|grid|planilha|resumo)\b/.test(normalized);
  const wantsChart = /\b(grafico|chart|barra|barras|linha|linhas|area|pizza|pie|donut|rosca|dispersao|scatter|combo)\b/.test(normalized);
  const wantsOneOfEachChart =
    /\b(um grafico de cada|um de cada|cada tipo|todos os tipos|todos os graficos|todos os charts)\b/.test(normalized);
  const wantsMultipleArtifacts =
    wantsDashboard ||
    wantsOneOfEachChart ||
    /\b(tambem|alem de|e uma tabela|e um grafico|e tambem)\b/.test(normalized);
  const topNMatch = normalized.match(/\btop\s+(\d{1,3})\b/);
  const groupByInitialLetter =
    /\b(letra inicial|mesma letra|initial letter|same letter)\b/.test(normalized);

  let chartType: DashboardIntent['chartType'] = null;
  if (/\b(linha|linhas|line)\b/.test(normalized)) chartType = 'line';
  else if (/\b(area)\b/.test(normalized)) chartType = 'area';
  else if (/\b(pizza|pie)\b/.test(normalized)) chartType = 'pie';
  else if (/\b(donut|rosca)\b/.test(normalized)) chartType = 'donut';
  else if (/\b(dispersao|scatter)\b/.test(normalized)) chartType = 'scatter';
  else if (/\b(combo)\b/.test(normalized)) chartType = 'combo';
  else if (/\b(barra|barras|bar)\b/.test(normalized)) chartType = 'bar';

  const requestedChartTypes = getRequestedChartTypes(normalized);
  const chartTypes = wantsOneOfEachChart
    ? (['bar', 'pie', 'donut', 'line', 'area'] as const)
    : requestedChartTypes.length > 0
      ? requestedChartTypes
      : chartType
        ? [chartType]
        : [];

  return {
    wantsDashboard,
    wantsChart,
    wantsTable,
    wantsMultipleArtifacts,
    chartType,
    chartTypes: [...chartTypes],
    tableOnly: wantsTable && !wantsChart && !wantsDashboard,
    chartOnly: wantsChart && !wantsTable && !wantsDashboard,
    topN: topNMatch ? Number(topNMatch[1]) : undefined,
    groupByInitialLetter,
  };
}

function getRequestedChartTypes(normalizedRequest: string) {
  const chartTypes: DashboardIntent['chartTypes'] = [];

  if (/\b(barra|barras|bar)\b/.test(normalizedRequest)) chartTypes.push('bar');
  if (/\b(pizza|pie)\b/.test(normalizedRequest)) chartTypes.push('pie');
  if (/\b(donut|rosca)\b/.test(normalizedRequest)) chartTypes.push('donut');
  if (/\b(linha|linhas|line)\b/.test(normalizedRequest)) chartTypes.push('line');
  if (/\b(area)\b/.test(normalizedRequest)) chartTypes.push('area');
  if (/\b(combo)\b/.test(normalizedRequest)) chartTypes.push('combo');
  if (/\b(dispersao|scatter)\b/.test(normalizedRequest)) chartTypes.push('scatter');

  return [...new Set(chartTypes)];
}

function selectColumns(dataset: StructuredDataset, userRequest: string): ColumnSelection {
  const numeric = dataset.columns.filter((column) => column.type === 'number');
  const temporal = dataset.columns.filter((column) => column.type === 'date');
  const categorical = dataset.columns.filter(
    (column) => column.type === 'string' || column.type === 'boolean'
  );
  const promptTokens = buildMatchTokens(userRequest);
  const dimensionHintTokens = extractDimensionHintTokens(userRequest);

  const matchedMetric = pickBestColumn(numeric, promptTokens);
  const requestedDimension =
    pickBestColumn([...temporal, ...categorical], promptTokens, dimensionHintTokens) ??
    temporal[0] ??
    categorical[0];
  const requestedEntityColumn = pickBestColumn(
    categorical.filter((column) => column.key !== requestedDimension?.key),
    promptTokens
  );
  const requestedMetric = matchedMetric ?? (!requestedEntityColumn ? numeric[0] : undefined);
  const secondMetric = numeric.find((column) => column.key !== requestedMetric?.key);
  const intent = inferIntent(userRequest);
  const derivedDimensionSource = pickBestColumn(categorical, promptTokens) ?? categorical[0];

  if (derivedDimensionSource && intent.groupByInitialLetter) {
    const entityMetricSource = requestedEntityColumn ?? derivedDimensionSource;
    return {
      dimension: derivedDimensionSource,
      metric: entityMetricSource,
      secondaryMetric: secondMetric,
      scatterMetricX: requestedMetric,
      scatterMetricY: secondMetric,
      metricAggregation: 'count_distinct',
      metricLabel: entityMetricSource.label,
      metricSourceKey: entityMetricSource.key,
      derivedDimension: {
        key: `${derivedDimensionSource.key}_initial`,
        label: `Inicial de ${derivedDimensionSource.label}`,
        transform: 'initial_letter',
        sourceKey: derivedDimensionSource.key,
      },
    };
  }

  if (requestedEntityColumn && (!matchedMetric || shouldPreferEntityCount(promptTokens))) {
    const entityLabel = deriveEntityLabel(promptTokens, requestedEntityColumn.label);
    return {
      dimension: requestedDimension,
      metric: requestedEntityColumn,
      secondaryMetric: secondMetric,
      scatterMetricX: requestedMetric,
      scatterMetricY: secondMetric,
      metricAggregation: 'count_distinct',
      metricLabel: entityLabel,
      metricSourceKey: requestedEntityColumn.key,
    };
  }

  return {
    dimension: requestedDimension,
    metric: requestedMetric,
    secondaryMetric: secondMetric,
    scatterMetricX: requestedMetric,
    scatterMetricY: secondMetric,
    metricAggregation: requestedMetric ? 'sum' : requestedDimension ? 'count' : undefined,
    metricLabel: requestedMetric
      ? requestedMetric.label
      : requestedDimension
        ? 'Quantidade de registros'
        : undefined,
    metricSourceKey: requestedMetric?.key,
  };
}

function buildChartBlock(
  dataset: StructuredDataset,
  selection: ColumnSelection,
  requestedType: DashboardIntent['chartType'],
  intent?: DashboardIntent,
  blockId = 'chart-primary'
): GeneratedDashboardToolResult['blocks'][number] {
  const dimension = selection.dimension!;
  const metric = selection.metric;
  const metricKey = metric?.key ?? '__row_count__';
  const metricLabel = selection.metricLabel ?? metric?.label ?? 'Quantidade de registros';
  const metricAggregation = selection.metricAggregation ?? (metric ? 'sum' : 'count');
  const chartType = requestedType ?? (dimension.type === 'date' ? 'line' : 'bar');
  const dimensionConfig = selection.derivedDimension
    ? {
        key: selection.derivedDimension.key,
        label: selection.derivedDimension.label,
        sourceKey: selection.derivedDimension.sourceKey,
        transform: selection.derivedDimension.transform,
        type: 'string' as const,
      }
    : {
        key: dimension.key,
        label: dimension.label,
        type: dimension.type,
      };
  const grouped = aggregateRows(dataset.rows, dimensionConfig, [
    {
      key: metricKey,
      aggregation: metricAggregation,
      sourceKey: selection.metricSourceKey ?? metric?.key,
      label: metricLabel,
    },
  ]);
  const effectiveDimensionKey = dimensionConfig.key;
  const effectiveDimensionLabel = dimensionConfig.label;

  return {
    id: blockId,
    kind: 'chart',
    title: `${metricLabel} por ${effectiveDimensionLabel}`,
    description: `Visualizacao principal baseada em ${metricLabel} agrupado por ${effectiveDimensionLabel}.`,
    layout: { x: 0, y: 0, w: 8, h: 3 },
    dataset: buildDatasetRef(dataset),
    exports: [
      {
        format: 'pdf',
        scope: 'block',
        artifactId: blockId,
        fileName: `${slugify(metricLabel)}-por-${slugify(effectiveDimensionLabel)}-${chartType}.pdf`,
      },
    ],
    render: {
      chartType,
      xAxis: {
        key: effectiveDimensionKey,
        label: effectiveDimensionLabel,
        type: dimensionConfig.type === 'date' ? 'date' : 'category',
      },
      yAxis: {
        key: metricKey,
        label: metricLabel,
        type: 'number',
      },
      series: [
        {
          key: metricKey,
          label: metricLabel,
          type: chartType === 'combo' ? 'bar' : undefined,
        },
      ],
      dimensions: [
        {
          key: effectiveDimensionKey,
          label: effectiveDimensionLabel,
          type: dimensionConfig.type === 'string' ? 'string' : mapDimensionType(dimension.type),
        },
      ],
      metrics: [
        {
          key: metricKey,
          label: metricLabel,
          aggregation: metricAggregation,
        },
      ],
      filters: buildFilterDefinitions(dataset),
      data: orderChartData(
        grouped,
        selection.derivedDimension
          ? { ...dimension, key: effectiveDimensionKey, label: effectiveDimensionLabel, type: 'string' }
          : dimension,
        metricKey,
        chartType,
        intent?.topN
      ),
      emptyState: 'Nao ha dados suficientes para renderizar este grafico.',
    },
  };
}

function buildScatterChartBlock(
  dataset: StructuredDataset,
  metricX: DatasetColumnProfile,
  metricY: DatasetColumnProfile
): GeneratedDashboardToolResult['blocks'][number] {
  return {
    id: 'chart-scatter',
    kind: 'chart',
    title: `${metricY.label} versus ${metricX.label}`,
    description: 'Grafico de dispersao entre duas metricas numericas.',
    layout: { x: 0, y: 0, w: 8, h: 3 },
    dataset: buildDatasetRef(dataset),
    exports: [
      {
        format: 'pdf',
        scope: 'block',
        artifactId: 'chart-scatter',
        fileName: `${slugify(metricY.label)}-vs-${slugify(metricX.label)}.pdf`,
      },
    ],
    render: {
      chartType: 'scatter',
      xAxis: {
        key: metricX.key,
        label: metricX.label,
        type: 'number',
      },
      yAxis: {
        key: metricY.key,
        label: metricY.label,
        type: 'number',
      },
      series: [
        {
          key: metricY.key,
          label: metricY.label,
        },
      ],
      metrics: [
        {
          key: metricX.key,
          label: metricX.label,
          aggregation: 'none',
        },
        {
          key: metricY.key,
          label: metricY.label,
          aggregation: 'none',
        },
      ],
      data: dataset.rows
        .filter(
          (row) => typeof row[metricX.key] === 'number' && typeof row[metricY.key] === 'number'
        )
        .slice(0, 500)
        .map((row) => ({
          [metricX.key]: row[metricX.key],
          [metricY.key]: row[metricY.key],
        })),
      emptyState: 'Nao ha pontos suficientes para o grafico de dispersao.',
    },
  };
}

function buildTableBlock(
  dataset: StructuredDataset,
  selection: ColumnSelection,
  intent: DashboardIntent,
  userRequest: string
): GeneratedDashboardToolResult['blocks'][number] {
  const summaryTable = buildSummaryTable(dataset, selection, intent, userRequest);

  if (summaryTable) {
    return summaryTable;
  }

  return {
    id: 'table-primary',
    kind: 'table',
    title: 'Tabela de apoio',
    description: 'Amostra organizada do dataset para inspecao detalhada.',
    layout: { x: 0, y: 3, w: 12, h: 3 },
    dataset: buildDatasetRef(dataset),
    exports: [
      {
        format: 'xlsx',
        scope: 'block',
        artifactId: 'table-primary',
        fileName: `${slugify(dataset.name ?? 'dataset')}.xlsx`,
      },
    ],
    render: {
      columns: dataset.columns.map((column) => ({
        key: column.key,
        label: column.label,
        type: mapDimensionType(column.type),
        sortable: true,
      })),
      rows: dataset.rows.slice(0, 100),
      filters: buildFilterDefinitions(dataset),
      summary: `Mostrando ${Math.min(dataset.rows.length, 100)} de ${dataset.rowCount} linhas disponiveis.`,
      emptyState: 'Nenhuma linha disponivel para exibir.',
    },
  };
}

function buildKpiBlocks(
  dataset: StructuredDataset,
  selection: ColumnSelection
): GeneratedDashboardToolResult['blocks'] {
  const blocks: GeneratedDashboardToolResult['blocks'] = [];
  const metric = selection.metric;

  blocks.push({
    id: 'kpi-row-count',
    kind: 'kpi',
    title: 'Linhas analisadas',
    description: 'Quantidade total de registros considerados nesta analise.',
    layout: { x: 0, y: 0, w: 2, h: 2 },
    dataset: buildDatasetRef(dataset),
    render: {
      metric: {
        key: 'row_count',
        label: 'Linhas',
        aggregation: 'count',
      },
      value: dataset.rowCount,
    },
  });

  if (metric) {
    const total =
      selection.metricAggregation === 'count_distinct'
        ? new Set(
            dataset.rows.map((row) =>
              JSON.stringify(row[selection.metricSourceKey ?? metric.key] ?? null)
            )
          ).size
        : selection.metricAggregation === 'count'
          ? dataset.rowCount
          : dataset.rows.reduce((sum, row) => {
              const value = row[metric.key];
              return typeof value === 'number' ? sum + value : sum;
            }, 0);

    blocks.push({
      id: 'kpi-primary-metric',
      kind: 'kpi',
      title: selection.metricLabel ?? metric.label,
      description:
        selection.metricAggregation === 'count_distinct'
          ? `Quantidade distinta observada para ${selection.metricLabel ?? metric.label}.`
          : selection.metricAggregation === 'count'
            ? `Quantidade total observada para ${selection.metricLabel ?? metric.label}.`
            : `Soma total observada para ${metric.label}.`,
      layout: { x: 2, y: 0, w: 3, h: 2 },
      dataset: buildDatasetRef(dataset),
      render: {
        metric: {
          key: selection.metricSourceKey ?? metric.key,
          label: selection.metricLabel ?? metric.label,
          aggregation:
            selection.metricAggregation === 'count_distinct'
              ? 'count_distinct'
              : selection.metricAggregation === 'count'
                ? 'count'
                : 'sum',
        },
        value: Number(total.toFixed(2)),
      },
    });
  }

  return blocks;
}

function buildDashboardContainerBlock(blockIds: string[]) {
  return {
    id: 'dashboard-root',
    kind: 'dashboard' as const,
    title: 'Dashboard gerado',
    description: 'Composicao principal dos artefatos desta analise.',
    layout: { x: 0, y: 0, w: 12, h: 1 },
    exports: [
      {
        format: 'pdf' as const,
        scope: 'dashboard' as const,
        artifactId: 'dashboard-root',
        fileName: 'dashboard.pdf',
        targetBlockIds: blockIds,
      },
    ],
    render: {
      layout: {
        mode: 'grid' as const,
        columns: 12,
        gap: 16,
        rowHeight: 120,
      },
      blockIds,
      narrative: 'Dashboard montado automaticamente a partir do pedido do usuario e do dataset identificado.',
      filters: [],
    },
  };
}

function buildErrorBlock(message: string) {
  return {
    id: `error-${slugify(message).slice(0, 24) || 'artifact'}`,
    kind: 'error' as const,
    title: 'Limite encontrado',
    description: 'Nao foi possivel cumprir parte do pedido.',
    render: {
      code: 'unsupported_visualization',
      message,
      recoverable: true,
      suggestions: [
        'Tente pedir uma tabela resumida.',
        'Tente informar explicitamente qual coluna usar como eixo ou metrica.',
      ],
    },
  };
}

function buildErrorToolResult(
  message: string,
  options: { code: string; suggestions?: string[] }
): GeneratedDashboardToolResult {
  return generatedDashboardToolResultSchema.parse({
    kind: 'generated_dashboard_artifacts',
    version: '1',
    status: 'error',
    message,
    summary: message,
    blocks: [
      {
        id: 'error-root',
        kind: 'error',
        title: 'Nao foi possivel gerar o dashboard',
        render: {
          code: options.code,
          message,
          recoverable: true,
          suggestions: options.suggestions,
        },
      },
    ],
  });
}

function buildDatasetRef(dataset: StructuredDataset) {
  return {
    datasetId: dataset.attachmentId ?? dataset.name ?? 'dataset',
    rowCount: dataset.materializedRowCount,
    sampled: dataset.sampled,
    rowStart: 0,
    rowEnd: dataset.materializedRowCount,
  };
}

function buildTopLevelExports(blocks: GeneratedDashboardToolResult['blocks']) {
  const hasDashboard = blocks.some((block) => block.kind === 'dashboard');
  const exports: Array<{
    format: 'pdf' | 'xlsx';
    scope: 'block' | 'dashboard' | 'dataset';
    artifactId?: string;
    fileName?: string;
    targetBlockIds?: string[];
  }> = [];

  if (hasDashboard) {
    exports.push({
      format: 'pdf',
      scope: 'dashboard',
      artifactId: 'dashboard-root',
      fileName: 'dashboard.pdf',
      targetBlockIds: blocks.filter((block) => block.kind !== 'dashboard').map((block) => block.id),
    });
  }

  return exports;
}

function buildTitle(intent: DashboardIntent, dataset: StructuredDataset) {
  const sourceName = dataset.name?.replace(/\.[^.]+$/, '') || 'dados';
  if (intent.wantsDashboard) return `Dashboard de ${sourceName}`;
  if (intent.chartOnly) return `Grafico de ${sourceName}`;
  if (intent.tableOnly) return `Tabela de ${sourceName}`;
  return `Analise de ${sourceName}`;
}

function buildSummary(
  dataset: StructuredDataset,
  blocks: GeneratedDashboardToolResult['blocks'],
  errors: string[]
) {
  const parts = [
    `${dataset.rowCount} linhas e ${dataset.columnCount} colunas analisadas.`,
    `${blocks.filter((block) => block.kind !== 'dashboard' && block.kind !== 'error').length} artefato(s) principal(is) montado(s).`,
  ];

  if (dataset.warnings.length > 0) {
    parts.push(dataset.warnings[0]!.message);
  }

  if (errors.length > 0) {
    parts.push(errors[0]!);
  }

  return parts.join(' ');
}

function buildFilterDefinitions(dataset: StructuredDataset) {
  return dataset.columns
    .filter(
      (column) =>
        (column.type === 'string' || column.type === 'boolean') &&
        column.distinctSample.length > 0 &&
        column.distinctSample.length <= 8
    )
    .slice(0, 2)
    .map((column) => ({
      id: `${column.key}_filter`,
      label: column.label,
      column: column.key,
      type: 'multi_select' as const,
      options: column.distinctSample.map((value) => ({
        label: String(value),
        value,
      })),
    }));
}

function aggregateRows(
  rows: DatasetRow[],
  dimension: {
    key: string;
    label?: string;
    sourceKey?: string;
    transform?: 'initial_letter';
    type?: DatasetColumnProfile['type'] | 'string';
  },
  metrics: Array<{
    key: string;
    aggregation: 'sum' | 'count' | 'count_distinct';
    sourceKey?: string;
    label?: string;
  }>
) {
  const groups = new Map<string, Record<string, DatasetValue>>();
  const distinctTrackers = new Map<string, Set<string>>();

  for (const row of rows) {
    const rawDimensionValue = dimension.sourceKey ? row[dimension.sourceKey] : row[dimension.key];
    const dimensionValue = transformDimensionValue(rawDimensionValue, dimension.transform);
    const groupKey = String(dimensionValue ?? 'Sem valor');
    const current = groups.get(groupKey) ?? {
      [dimension.key]: dimensionValue ?? 'Sem valor',
    };

    for (const metric of metrics) {
      const currentMetric = current[metric.key];

      if (metric.aggregation === 'count') {
        const nextValue = (typeof currentMetric === 'number' ? currentMetric : 0) + 1;
        current[metric.key] = nextValue;
        continue;
      }

      if (metric.aggregation === 'count_distinct') {
        const trackerKey = `${groupKey}::${metric.key}`;
        const distinctValues = distinctTrackers.get(trackerKey) ?? new Set<string>();
        const rowMetric = metric.sourceKey ? row[metric.sourceKey] : row[metric.key];
        const normalizedValue = JSON.stringify(rowMetric ?? null);
        distinctValues.add(normalizedValue);
        distinctTrackers.set(trackerKey, distinctValues);
        current[metric.key] = distinctValues.size;
        continue;
      }

      const rowMetric = metric.sourceKey ? row[metric.sourceKey] : row[metric.key];
      const nextValue =
        (typeof currentMetric === 'number' ? currentMetric : 0) +
        (typeof rowMetric === 'number' ? rowMetric : 0);
      current[metric.key] = Number(nextValue.toFixed(2));
    }

    groups.set(groupKey, current);
  }

  return [...groups.values()];
}

function orderChartData(
  rows: Array<Record<string, DatasetValue>>,
  dimension: DatasetColumnProfile,
  metricKey: string,
  chartType: DashboardIntent['chartType'] | 'bar',
  topN?: number
) {
  const sorted = [...rows];
  const limit =
    topN && topN > 0
      ? topN
      : chartType === 'pie' || chartType === 'donut' || chartType === 'bar'
        ? 12
        : 50;

  if (dimension.type === 'date') {
    sorted.sort((left, right) => {
      const leftValue = Date.parse(String(left[dimension.key] ?? ''));
      const rightValue = Date.parse(String(right[dimension.key] ?? ''));
      return leftValue - rightValue;
    });
    return sorted.slice(0, limit);
  }

  if (chartType === 'pie' || chartType === 'donut' || chartType === 'bar') {
    sorted.sort(
      (left, right) =>
        Number(right[metricKey] ?? 0) - Number(left[metricKey] ?? 0)
    );
    return sorted.slice(0, limit);
  }

  return sorted.slice(0, limit);
}

function buildSummaryTable(
  dataset: StructuredDataset,
  selection: ColumnSelection,
  intent: DashboardIntent,
  userRequest: string
): GeneratedDashboardToolResult['blocks'][number] | null {
  const dimension = selection.dimension;
  if (!dimension) {
    return null;
  }

  const shouldSummarize =
    intent.wantsChart ||
    intent.wantsDashboard ||
    /\b(por|relacao|ranking|top|total|totais|resumo)\b/.test(normalizeText(userRequest));

  if (!shouldSummarize) {
    return null;
  }

  const metric = selection.metric;
  const metricKey = metric?.key ?? '__row_count__';
  const metricLabel = selection.metricLabel ?? metric?.label ?? 'Quantidade de registros';
  const metricAggregation = selection.metricAggregation ?? (metric ? 'sum' : 'count');
  const dimensionConfig = selection.derivedDimension
    ? {
        key: selection.derivedDimension.key,
        label: selection.derivedDimension.label,
        sourceKey: selection.derivedDimension.sourceKey,
        transform: selection.derivedDimension.transform,
        type: 'string' as const,
      }
    : {
        key: dimension.key,
        label: dimension.label,
        type: dimension.type,
      };
  const groupedRows = aggregateRows(dataset.rows, dimensionConfig, [
    {
      key: metricKey,
      aggregation: metricAggregation,
      sourceKey: selection.metricSourceKey ?? metric?.key,
      label: metricLabel,
    },
  ]);
  const effectiveDimensionKey = dimensionConfig.key;
  const effectiveDimensionLabel = dimensionConfig.label;

  const orderedRows = [...groupedRows]
    .sort((left, right) => Number(right[metricKey] ?? 0) - Number(left[metricKey] ?? 0))
    .slice(0, intent.topN && intent.topN > 0 ? intent.topN : 50);

  return {
    id: 'table-primary',
    kind: 'table',
    title: `${metricLabel} por ${effectiveDimensionLabel}`,
    description: `Resumo tabular agrupado por ${effectiveDimensionLabel}.`,
    layout: { x: 0, y: 3, w: 12, h: 3 },
    dataset: buildDatasetRef(dataset),
    exports: [
      {
        format: 'xlsx',
        scope: 'block',
        artifactId: 'table-primary',
        fileName: `${slugify(metricLabel)}-por-${slugify(effectiveDimensionLabel)}.xlsx`,
      },
    ],
    render: {
      columns: [
        {
          key: effectiveDimensionKey,
          label: effectiveDimensionLabel,
          type: dimensionConfig.type === 'string' ? 'string' : mapDimensionType(dimension.type),
          sortable: true,
        },
        {
          key: metricKey,
          label: metricLabel,
          type: 'number',
          sortable: true,
        },
      ],
      rows: orderedRows,
      defaultSort: {
        column: metricKey,
        direction: 'desc',
      },
      filters: buildFilterDefinitions(dataset),
      summary: `Mostrando ${orderedRows.length} grupo(s) agregados a partir de ${dataset.rowCount} linhas.`,
      emptyState: 'Nenhum grupo disponivel para exibir.',
    },
  };
}

function mapDimensionType(type: DatasetColumnProfile['type']) {
  switch (type) {
    case 'number':
      return 'number';
    case 'date':
      return 'date';
    case 'boolean':
      return 'boolean';
    default:
      return 'string';
  }
}

function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function buildMatchTokens(value: string) {
  const normalized = normalizeText(value);
  const rawTokens = normalized.split(/[^a-z0-9]+/).filter(Boolean);
  const expanded = new Set<string>();

  for (const token of rawTokens) {
    expanded.add(token);
    for (const alias of getSemanticAliases(token)) {
      expanded.add(alias);
    }
    if (token.endsWith('s') && token.length > 3) {
      expanded.add(token.slice(0, -1));
    }
    if (token.endsWith('es') && token.length > 4) {
      expanded.add(token.slice(0, -2));
    }
  }

  return expanded;
}

function extractDimensionHintTokens(value: string) {
  const normalized = normalizeText(value);

  // Pattern: "por/per/by <phrase>" — explicit grouping keyword
  const byMatch = normalized.match(/\b(?:por|per|by)\s+([a-z0-9_\s]+)/);
  if (byMatch?.[1]) {
    const phrase = byMatch[1]
      .split(/\b(?:com|baseado|considerando|usando|where|with|based|only|apenas)\b/)[0]
      ?.trim() ?? '';
    const narrowed = phrase.split(/\s+/).slice(0, 3).join(' ');
    return buildMatchTokens(narrowed);
  }

  // Pattern: "top N <noun>" — implicit grouping by the noun after the number
  // e.g. "top 5 países", "top 10 cidades"
  const topNMatch = normalized.match(/\btop\s+\d+\s+([a-z][a-z0-9_\s]*)/);
  if (topNMatch?.[1]) {
    const phrase = topNMatch[1]
      .split(/\b(?:com|que|que|de|do|da|dos|das|mais|menos|maior|menor)\b/)[0]
      ?.trim() ?? '';
    const narrowed = phrase.split(/\s+/).slice(0, 2).join(' ');
    return buildMatchTokens(narrowed);
  }

  return new Set<string>();
}

function pickBestColumn(
  columns: DatasetColumnProfile[],
  promptTokens: Set<string>,
  priorityTokens?: Set<string>
) {
  let best: { column: DatasetColumnProfile; score: number } | null = null;

  for (const column of columns) {
    const score = scoreColumnAgainstPrompt(column, promptTokens, priorityTokens);
    if (score <= 0) continue;

    if (!best || score > best.score) {
      best = { column, score };
    }
  }

  return best?.column;
}

function scoreColumnAgainstPrompt(
  column: DatasetColumnProfile,
  promptTokens: Set<string>,
  priorityTokens?: Set<string>
) {
  if (promptTokens.size === 0) return 0;

  const columnTokens = buildMatchTokens(`${column.label} ${column.key} ${column.sourceName ?? ''}`);
  let score = 0;

  for (const token of columnTokens) {
    if (promptTokens.has(token)) {
      score += 2;
    }

    if (priorityTokens?.has(token)) {
      score += 4;
    }
  }

  return score;
}

function getSemanticAliases(token: string) {
  const aliasMap: Record<string, string[]> = {
    pais: ['country', 'countries', 'nation'],
    paises: ['country', 'countries', 'nation'],
    country: ['pais', 'paises'],
    countries: ['pais', 'paises', 'country'],
    cliente: ['customer', 'customers', 'client', 'clients'],
    clientes: ['customer', 'customers', 'client', 'clients'],
    customer: ['cliente', 'clientes'],
    customers: ['cliente', 'clientes'],
    nome: ['name'],
    name: ['nome'],
    inicial: ['initial', 'letter', 'letra'],
    letra: ['letter', 'initial', 'inicial'],
    data: ['date', 'subscription'],
    date: ['data'],
  };

  return aliasMap[token] ?? [];
}

function shouldPreferEntityCount(promptTokens: Set<string>) {
  const entityTokens = ['cliente', 'clientes', 'customer', 'customers', 'usuario', 'usuarios', 'user', 'users'];
  for (const token of entityTokens) {
    if (promptTokens.has(token)) {
      return true;
    }
  }

  return false;
}

/**
 * Derives a human-friendly metric label from the prompt tokens.
 * When the user says "clientes" and we pick Customer Id as the entity column,
 * we want to show "Clientes" rather than "Customer Id".
 */
function deriveEntityLabel(promptTokens: Set<string>, fallbackLabel: string): string {
  if (promptTokens.has('clientes') || promptTokens.has('cliente')) return 'Clientes';
  if (promptTokens.has('customers') || promptTokens.has('customer')) return 'Customers';
  if (promptTokens.has('usuarios') || promptTokens.has('usuario')) return 'Usuários';
  if (promptTokens.has('users') || promptTokens.has('user')) return 'Users';
  return fallbackLabel;
}

function transformDimensionValue(
  value: DatasetValue,
  transform?: 'initial_letter'
) {
  if (transform === 'initial_letter') {
    const text = String(value ?? '').trim();
    if (!text) return 'Sem valor';
    return text[0]?.toUpperCase() ?? 'Sem valor';
  }

  return value;
}

function slugify(value: string) {
  return normalizeText(value).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
