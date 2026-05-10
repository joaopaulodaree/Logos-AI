import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';

import { runGenerateDashboard } from '../src/services/dashboard-generation.service.js';
import { shouldForceGenerateDashboardTool } from '../src/services/ai.service.js';
import { processAttachmentToDataset, processTextToDataset } from '../src/services/dataset-processing.service.js';
import { resolveDatasetFromChatContext } from '../src/services/dataset-context.service.js';
import { buildGeneratedDashboardExport } from '../src/services/generated-dashboard-export.service.js';
import { buildGenerateDashboardReplayReport } from '../src/services/generate-dashboard-replay-report.service.js';
import type { AttachmentRecord } from '../src/services/attachments.repository.js';
import type { PersistedGeneratedDashboardArtifactRecord } from '../src/services/generated-dashboard-persistence.service.js';

const repoRoot = path.resolve(process.cwd(), '..');
const fixturesDir = path.resolve(process.cwd(), 'tests', 'fixtures', 'generate-dashboard');
const logsDir = path.resolve(
  repoRoot,
  '.specs',
  'features',
  'generate-dashboard',
  'test-logs'
);

mkdirSync(logsDir, { recursive: true });

function writeLog(name: string, payload: unknown) {
  const filePath = path.join(logsDir, `${name}.json`);
  writeFileSync(
    filePath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        payload,
      },
      null,
      2
    ),
    'utf8'
  );
}

function loadFixture(name: string) {
  return readFileSync(path.join(fixturesDir, name));
}

function decodePdfHexText(hex: string) {
  const bigEndian = Buffer.from(hex, 'hex');
  const littleEndian = Buffer.allocUnsafe(bigEndian.length);

  for (let index = 0; index < bigEndian.length; index += 2) {
    littleEndian[index] = bigEndian[index + 1] ?? 0;
    littleEndian[index + 1] = bigEndian[index] ?? 0;
  }

  return littleEndian.toString('utf16le').replace(/^\uFEFF/, '');
}

function extractPdfText(buffer: Buffer) {
  const content = buffer.toString('utf8');
  const matches = [...content.matchAll(/<([0-9A-F]+)>\s*Tj/g)];
  return matches.map((match) => decodePdfHexText(match[1] ?? '')).join('\n');
}

function createAttachment(params: {
  name: string;
  extension: string;
  mimeType: string;
  content: Buffer;
}): AttachmentRecord {
  return {
    id: 'fixture-attachment',
    chatId: 'fixture-chat',
    userId: 'fixture-user',
    originalName: params.name,
    mimeType: params.mimeType,
    extension: params.extension,
    sizeBytes: params.content.byteLength,
    storageKind: 'db',
    content: params.content,
    extractedText: undefined,
    processingStatus: 'ready',
    processingError: undefined,
    createdAt: '2026-05-09T00:00:00.000Z',
  };
}

function createPersistedArtifactRecord(
  payload: Awaited<ReturnType<typeof runGenerateDashboard>>,
  options: {
    format: 'pdf' | 'xlsx';
    sourceArtifactId: string;
    targetBlockIds: string[];
    fileName: string;
  }
): PersistedGeneratedDashboardArtifactRecord {
  return {
    id: `artifact-${options.format}`,
    chatId: 'fixture-chat',
    userId: 'fixture-user',
    messageId: null,
    toolCallId: null,
    format: options.format,
    scope: 'block',
    sourceArtifactId: options.sourceArtifactId,
    targetBlockIds: options.targetBlockIds,
    fileName: options.fileName,
    payload,
    createdAt: '2026-05-09T00:00:00.000Z',
    expiresAt: '2026-05-10T00:00:00.000Z',
  };
}

test('CSV fixture parses and supports customer-by-country chart intent', async () => {
  const csvBuffer = loadFixture('customers_by_country.csv');
  const attachment = createAttachment({
    name: 'customers_by_country.csv',
    extension: '.csv',
    mimeType: 'text/csv',
    content: csvBuffer,
  });

  const dataset = await processAttachmentToDataset(attachment, {
    sourceName: attachment.originalName,
    promptText: 'gere um grafico da relacao de clientes por pais',
  });

  assert.equal(dataset.status, 'ready');

  const csvText = csvBuffer.toString('utf8');
  const result = await runGenerateDashboard(
    { userRequest: 'gere um grafico da relacao de clientes por pais' },
    {
      messages: [
        {
          id: 'msg-1',
          role: 'user',
          content: csvText,
        },
      ],
    } as never
  );

  writeLog('chart-customers-by-country', {
    dataset,
    result,
  });

  const chartBlock = result.blocks.find((block) => block.kind === 'chart');
  assert.ok(chartBlock && chartBlock.kind === 'chart');
  assert.equal(chartBlock.render?.xAxis.label.toLowerCase(), 'pais');
  assert.match((chartBlock.render?.yAxis?.label ?? '').toLowerCase(), /cliente|quantidade/);
  assert.ok((chartBlock.render?.data.length ?? 0) >= 5);

  const brasil = chartBlock.render?.data.find((row) => row.pais === 'Brasil');
  assert.ok(brasil);
  assert.equal(
    Number(brasil?.[chartBlock.render?.yAxis?.key ?? '__missing__'] ?? 0),
    3
  );
});

test('mixed prompt plus pasted CSV should still resolve inline dataset', async () => {
  const csvText = loadFixture('customers_by_country.csv').toString('utf8');

  const result = await runGenerateDashboard(
    { userRequest: 'gere uma tabela por pais com clientes' },
    {
      messages: [
        {
          id: 'msg-mixed',
          role: 'user',
          content: `Gere uma tabela por pais com clientes.\n\n${csvText}`,
        },
      ],
    } as never
  );

  writeLog('mixed-prompt-inline-csv', {
    result,
  });

  const tableBlock = result.blocks.find((block) => block.kind === 'table');
  assert.ok(tableBlock && tableBlock.kind === 'table');
});

test('follow-up prompt reuses previous pasted tabular dataset instead of falling back to unrelated context', async () => {
  const previousInline = [
    '| pais | clientes | receita |',
    '| --- | ---: | ---: |',
    '| Brasil | 12 | 1000 |',
    '| Chile | 8 | 700 |',
  ].join('\n');

  const resolution = await resolveDatasetFromChatContext({
    messages: [
      { id: 'u1', role: 'user', content: previousInline },
      { id: 'a1', role: 'assistant', content: 'Tabela simples gerada.' },
      { id: 'u2', role: 'user', content: 'agora gere uma tabela interativa' },
    ],
  });

  writeLog('follow-up-inline-resolution', {
    parsedPreviousInline: processTextToDataset(previousInline, {
      sourceName: 'previous-inline-fixture',
    }),
    resolution,
  });

  assert.equal(resolution.status, 'resolved');
  if (resolution.status !== 'resolved') return;
  assert.equal(resolution.resolved.origin, 'conversation_history');
  assert.equal(resolution.resolved.sourceType, 'message_text');
  assert.equal(resolution.resolved.dataset.rowCount, 2);
});

test('XLSX fixture parses and export XLSX contains real table rows', async () => {
  const xlsxBuffer = loadFixture('customers_by_country.xlsx');
  const attachment = createAttachment({
    name: 'customers_by_country.xlsx',
    extension: '.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    content: xlsxBuffer,
  });

  const parsed = await processAttachmentToDataset(attachment, {
    sourceName: attachment.originalName,
    promptText: 'gere uma tabela por pais com clientes',
  });

  assert.equal(parsed.status, 'ready');
  if (parsed.status !== 'ready') return;

  const csvText = loadFixture('customers_by_country.csv').toString('utf8');
  const result = await runGenerateDashboard(
    { userRequest: 'gere uma tabela por pais com clientes' },
    {
      messages: [
        {
          id: 'msg-xlsx-export',
          role: 'user',
          content: csvText,
        },
      ],
    } as never
  );

  writeLog('xlsx-export-inspection', {
    parsed,
    result,
  });

  const tableBlock = result.blocks.find((block) => block.kind === 'table');
  assert.ok(tableBlock && tableBlock.kind === 'table');

  const exportRecord = createPersistedArtifactRecord(result, {
    format: 'xlsx',
    sourceArtifactId: tableBlock.id,
    targetBlockIds: [tableBlock.id],
    fileName: 'customers-by-country.xlsx',
  });

  const exported = await buildGeneratedDashboardExport(exportRecord);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(exported.content);

  const firstSheet = workbook.worksheets[0];
  const firstRowValues = firstSheet.getRow(1).values;
  const secondRowValues = firstSheet.getRow(2).values;

  writeLog('xlsx-export-workbook', {
    parsed,
    result,
    worksheets: workbook.worksheets.map((sheet) => ({
      name: sheet.name,
      rowCount: sheet.rowCount,
      firstRowValues: sheet.getRow(1).values,
      secondRowValues: sheet.getRow(2).values,
    })),
  });

  assert.notEqual(firstSheet.name, 'Resumo');
  assert.ok(Array.isArray(firstRowValues));
  assert.match(String(secondRowValues), /Mexico|Brasil|Peru|Colombia|Argentina|Chile/);
});

test('PDF export keeps real data lines instead of summary-only markdown-like output', async () => {
  const csvText = loadFixture('customers_by_country.csv').toString('utf8');
  const result = await runGenerateDashboard(
    { userRequest: 'gere uma tabela por pais com clientes' },
    {
      messages: [
        {
          id: 'msg-pdf',
          role: 'user',
          content: csvText,
        },
      ],
    } as never
  );

  writeLog('pdf-export-inspection', {
    result,
  });

  const tableBlock = result.blocks.find((block) => block.kind === 'table');
  assert.ok(tableBlock && tableBlock.kind === 'table');

  const exportRecord = createPersistedArtifactRecord(result, {
    format: 'pdf',
    sourceArtifactId: tableBlock.id,
    targetBlockIds: [tableBlock.id],
    fileName: 'customers-by-country.pdf',
  });

  const exported = await buildGeneratedDashboardExport(exportRecord);
  const parsedText = extractPdfText(exported.content);

  writeLog('pdf-export-text', {
    result,
    text: parsedText,
  });

  assert.match(parsedText, /Brasil|Argentina|Chile|Mexico/);
  assert.doesNotMatch(parsedText, /\[TABLE\]|\[CHART\]/);
});

test('10k CSV fixture generates top 10 country pie from dataset context', async () => {
  const csvBuffer = loadFixture('customers-10000.csv');
  const attachment = createAttachment({
    name: 'customers-10000.csv',
    extension: '.csv',
    mimeType: 'text/csv',
    content: csvBuffer,
  });

  const parsed = await processAttachmentToDataset(attachment, {
    sourceName: attachment.originalName,
    promptText:
      'gere um grafico de pizza com apenas os top 10 paises com mais clientes',
  });

  assert.equal(parsed.status, 'ready');
  if (parsed.status !== 'ready') return;
  assert.equal(parsed.dataset.rowCount, 10_000);
  assert.equal(parsed.dataset.materializedRowCount, 5_000);
  assert.equal(parsed.dataset.truncatedRows, true);

  const result = await runGenerateDashboard(
    {
      userRequest:
        'gere um grafico de pizza da relacao de clientes por pais com apenas os top 10 paises com mais clientes',
    },
    {
      messages: [
        {
          id: 'msg-10k',
          role: 'user',
          content: [
            'Gere um grafico de pizza da relacao de clientes por pais com apenas os top 10 paises com mais clientes.',
            csvBuffer.toString('utf8'),
          ].join('\n\n'),
        },
      ],
    } as never
  );

  writeLog('chart-customers-10000-top-10-country-pie', {
    parsedDataset: {
      rowCount: parsed.dataset.rowCount,
      materializedRowCount: parsed.dataset.materializedRowCount,
      truncatedRows: parsed.dataset.truncatedRows,
      warnings: parsed.dataset.warnings,
    },
    result,
  });

  const chartBlock = result.blocks.find((block) => block.kind === 'chart');
  assert.ok(chartBlock && chartBlock.kind === 'chart');
  assert.equal(chartBlock.render?.chartType, 'pie');
  assert.equal(chartBlock.render?.data.length, 10);
  assert.match(chartBlock.render?.xAxis.label.toLowerCase() ?? '', /country|pais/);
  assert.match(chartBlock.render?.yAxis?.label.toLowerCase() ?? '', /cliente|customer/);
  assert.equal(result.dataset?.rowCount, 10_000);
  assert.equal(result.dataset?.truncated, true);
});

test('country intent beats first name when 10k customer CSV asks by countries', async () => {
  const csvText = loadFixture('customers-10000.csv').toString('utf8');

  const result = await runGenerateDashboard(
    {
      userRequest:
        'gere um grafico de barras da relacao de clientes por paises com top 10',
    },
    {
      messages: [
        {
          id: 'msg-10k-countries',
          role: 'user',
          content: [
            'Gere um grafico de barras da relacao de clientes por paises com top 10.',
            csvText,
          ].join('\n\n'),
        },
      ],
    } as never
  );

  writeLog('chart-customers-10000-country-not-first-name', { result });

  const chartBlock = result.blocks.find((block) => block.kind === 'chart');
  assert.ok(chartBlock && chartBlock.kind === 'chart');
  assert.match(chartBlock.render?.xAxis.label.toLowerCase() ?? '', /country|pais/);
  assert.doesNotMatch(chartBlock.render?.xAxis.label.toLowerCase() ?? '', /first name/);
});

test('one-of-each chart request generates multiple country charts plus table', async () => {
  const csvText = loadFixture('customers-10000.csv').toString('utf8');

  const result = await runGenerateDashboard(
    {
      userRequest:
        'gere um dashboard com um grafico de cada tipo da relacao de clientes por pais e tambem uma tabela top 10',
    },
    {
      messages: [
        {
          id: 'msg-10k-each-chart',
          role: 'user',
          content: [
            'Gere um dashboard com um grafico de cada tipo da relacao de clientes por pais e tambem uma tabela top 10.',
            csvText,
          ].join('\n\n'),
        },
      ],
    } as never
  );

  writeLog('dashboard-customers-10000-one-of-each-chart', { result });

  const chartBlocks = result.blocks.filter((block) => block.kind === 'chart');
  const tableBlock = result.blocks.find((block) => block.kind === 'table');
  const chartTypes = new Set(
    chartBlocks.map((block) => (block.kind === 'chart' ? block.render?.chartType : undefined))
  );

  assert.ok(tableBlock && tableBlock.kind === 'table');
  assert.ok(chartBlocks.length >= 4);
  assert.ok(chartTypes.has('bar'));
  assert.ok(chartTypes.has('pie'));
  assert.ok(chartTypes.has('donut'));
  assert.ok(chartTypes.has('line'));

  for (const block of chartBlocks) {
    assert.equal(block.kind, 'chart');
    assert.match(block.render?.xAxis.label.toLowerCase() ?? '', /country|pais/);
  }
});

test('dashboard generation preserves original user prompt when model tool args are narrowed', async () => {
  const csvText = loadFixture('customers-10000.csv').toString('utf8');

  const result = await runGenerateDashboard(
    {
      userRequest:
        'Gere um dashboard com graficos de barras, rosca e pizza mostrando a distribuicao de clientes por pais e inclua uma tabela top 10.',
    },
    {
      messages: [
        {
          id: 'msg-original-one-of-each',
          role: 'user',
          content: [
            'Gere um dashboard com um grafico de cada tipo da relacao de clientes por pais baseado no .csv anexado. Analise o dataset inteiro, use apenas os top 10 paises com mais clientes nos graficos e tambem gere uma tabela top 10.',
            csvText,
          ].join('\n\n'),
        },
      ],
    } as never
  );

  writeLog('dashboard-preserves-original-one-of-each-prompt', { result });

  const chartTypes = new Set(
    result.blocks
      .filter((block) => block.kind === 'chart')
      .map((block) => (block.kind === 'chart' ? block.render?.chartType : undefined))
  );

  assert.ok(chartTypes.has('bar'));
  assert.ok(chartTypes.has('pie'));
  assert.ok(chartTypes.has('donut'));
  assert.ok(chartTypes.has('line'));
  assert.ok(chartTypes.has('area'));
});

test('replay report extracts generated dashboard artifacts for frontend inspection', () => {
  const artifact = {
    kind: 'generated_dashboard_artifacts',
    version: '1',
    status: 'ready',
    message: 'ok',
    blocks: [
      {
        id: 'chart-primary',
        kind: 'chart',
        title: 'Clientes por pais',
        render: {
          chartType: 'pie',
          xAxis: { key: 'pais', label: 'Pais', type: 'category' },
          yAxis: { key: 'clientes', label: 'Clientes', type: 'number' },
          series: [{ key: 'clientes', label: 'Clientes' }],
          data: [{ pais: 'Brasil', clientes: 3 }],
        },
      },
    ],
  };

  const report = buildGenerateDashboardReplayReport([
    {
      generatedAt: '2026-05-09T21:31:54.827Z',
      scenario: {
        id: 'attached-top-10-country-pie',
        description: 'Grafico de pizza por pais',
        turns: [],
      },
      chatId: 'chat-1',
      turns: [
        {
          label: 'pie-top-10-country',
          prompt: 'gere grafico',
          userMessageId: 'msg-1',
          attachmentIds: [],
          assistantText: 'feito',
          toolCalls: [
            {
              id: 'tool-1',
              name: 'generate_dashboard',
              args: '{}',
              result: JSON.stringify(artifact),
            },
          ],
          persistedArtifacts: [],
        },
      ],
    },
  ]);

  assert.equal(report.scenarios[0]?.id, 'attached-top-10-country-pie');
  assert.equal(report.scenarios[0]?.turns[0]?.artifact?.blocks[0]?.kind, 'chart');
  assert.equal(report.scenarios[0]?.turns[0]?.error, undefined);
});

test('AI service forces generate_dashboard when chart prompt has tabular data context', () => {
  assert.equal(
    shouldForceGenerateDashboardTool([
      {
        role: 'user',
        content: 'gere um grafico de barras\n\nnome,pais\nAlice,Brasil\nBruno,Chile',
      },
    ]),
    true
  );

  assert.equal(
    shouldForceGenerateDashboardTool([
      {
        role: 'user',
        content: 'Gere um grafico de pizza baseado no .csv anexado.',
      },
    ]),
    true
  );

  assert.equal(
    shouldForceGenerateDashboardTool([
      {
        role: 'user',
        content: 'Qual grafico eu deveria usar para comparar categorias?',
      },
    ]),
    false
  );
});
