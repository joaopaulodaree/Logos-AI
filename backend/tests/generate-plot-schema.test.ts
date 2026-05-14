import test from 'node:test';
import assert from 'node:assert/strict';

import {
  plotAgentRequestSchema,
  plotAgentResponseSchema,
  plotToolResultSchema,
} from '../src/tools/generate-plot.schema.js';

test('plot tool schema accepts ready image result', () => {
  const result = plotToolResultSchema.parse({
    kind: 'plot_image',
    version: '1',
    status: 'ready',
    message: 'Grafico gerado.',
    title: 'Vendas por mes',
    artifactId: 'plot-1',
    image: {
      mimeType: 'image/png',
      width: 1200,
      height: 800,
      sizeBytes: 123456,
      endpoint: '/api/chats/chat-1/plot-artifacts/plot-1/image',
    },
    plot: {
      chartType: 'bar',
      x: 'mes',
      y: 'vendas',
      series: ['vendas'],
      rationale: 'Mes categorico e vendas numericas.',
    },
    dataset: {
      sourceType: 'message_text',
      rowCount: 3,
      columnCount: 2,
    },
  });

  assert.equal(result.status, 'ready');
  if (result.status !== 'ready') return;
  assert.equal(result.image.mimeType, 'image/png');
  assert.equal(result.plot.chartType, 'bar');
});

test('plot tool schema accepts structured error result', () => {
  const result = plotToolResultSchema.parse({
    kind: 'plot_image',
    version: '1',
    status: 'error',
    message: 'Preciso de dados tabulares para gerar o grafico.',
    error: {
      code: 'NO_DATA',
      cause: 'No tabular data found in prompt or attachments.',
      recoverable: true,
      clarificationPrompt: 'Envie uma tabela, CSV ou arquivo tabular.',
    },
  });

  assert.equal(result.status, 'error');
  if (result.status !== 'error') return;
  assert.equal(result.error.code, 'NO_DATA');
  assert.equal(result.error.recoverable, true);
});

test('plot agent request schema accepts backend envelope', () => {
  const result = plotAgentRequestSchema.parse({
    request_id: 'req-1',
    chat_id: 'chat-1',
    user_id: 'user-1',
    prompt: 'gere um grafico de barras',
    conversation_context: [
      {
        id: 'msg-1',
        role: 'user',
        content: 'mes,vendas\njan,10\nfev,20',
      },
    ],
    attachments: [
      {
        id: 'att-1',
        name: 'vendas.csv',
        mimeType: 'text/csv',
        sizeBytes: 24,
        extractedText: 'mes,vendas\njan,10\nfev,20',
        processingStatus: 'ready',
      },
    ],
    limits: {
      maxInputBytes: 1_000_000,
      maxRows: 10_000,
      maxPngBytes: 2_000_000,
    },
  });

  assert.equal(result.locale, 'pt-BR');
  assert.equal(result.attachments.length, 1);
});

test('plot agent response schema accepts ready response', () => {
  const result = plotAgentResponseSchema.parse({
    status: 'ready',
    message: 'Grafico gerado.',
    title: 'Vendas por mes',
    png_base64: 'iVBORw0KGgo=',
    mime_type: 'image/png',
    width: 1200,
    height: 800,
    size_bytes: 123456,
    plot: {
      chartType: 'bar',
      x: 'mes',
      y: 'vendas',
    },
    dataset: {
      sourceType: 'attachment',
      attachmentId: 'att-1',
      attachmentName: 'vendas.csv',
      rowCount: 2,
      columnCount: 2,
    },
  });

  assert.equal(result.status, 'ready');
  if (result.status !== 'ready') return;
  assert.equal(result.mime_type, 'image/png');
  assert.equal(result.dataset?.sourceType, 'attachment');
});

test('plot agent response schema rejects invalid ready response', () => {
  const parsed = plotAgentResponseSchema.safeParse({
    status: 'ready',
    message: 'Grafico gerado.',
    title: 'Vendas por mes',
    mime_type: 'image/png',
    width: 1200,
    height: 800,
    size_bytes: 123456,
    plot: {
      chartType: 'bar',
      x: 'mes',
      y: 'vendas',
    },
    dataset: {
      sourceType: 'message_text',
      rowCount: 3,
      columnCount: 2,
    },
  });

  assert.equal(parsed.success, false);
});
