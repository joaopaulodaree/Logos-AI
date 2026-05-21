import test from 'node:test';
import assert from 'node:assert/strict';

import { runSpreadsheetAgent } from '../src/services/spreadsheet-agent.client.js';
import type { SpreadsheetAgentRequest } from '../src/tools/spreadsheet-agent.schema.js';

const originalFetch = globalThis.fetch;
const originalBaseUrl = process.env.AGENT_BASE_URL;
const originalTimeout = process.env.SPREADSHEET_AGENT_TIMEOUT_MS;

function baseRequest(): SpreadsheetAgentRequest {
  return {
    request_id: 'req-spreadsheet-1',
    input: {
      userQuestion: 'Qual é o total de vendas?',
      target: {
        attachmentId: '11111111-1111-4111-8111-111111111111',
        originalName: 'vendas.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        base64Content: 'UEsDBBQA',
      },
    },
  };
}

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalBaseUrl === undefined) delete process.env.AGENT_BASE_URL;
  else process.env.AGENT_BASE_URL = originalBaseUrl;
  if (originalTimeout === undefined) delete process.env.SPREADSHEET_AGENT_TIMEOUT_MS;
  else process.env.SPREADSHEET_AGENT_TIMEOUT_MS = originalTimeout;
});

test('runSpreadsheetAgent posts request to correct URL and returns validated response', async () => {
  process.env.AGENT_BASE_URL = 'http://agents-test.local:8000';
  const calls: { url: string; init: RequestInit }[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return new Response(
      JSON.stringify({
        output: {
          success: true,
          message: 'Total de vendas: R$ 50.000',
          rowCount: 100,
          columnCount: 5,
          columns: ['mes', 'vendas', 'custo', 'lucro', 'regiao'],
          summary: 'Planilha com 100 linhas e 5 colunas.',
          dataPoints: [{ label: 'Total vendas', value: '50000' }],
          insights: ['Crescimento de 10% em relação ao mês anterior'],
          suggestions: [],
          availableSheets: ['Sheet1'],
          confidence: 'high',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const result = await runSpreadsheetAgent(baseRequest());

  assert.ok(result);
  assert.equal(result.output.success, true);
  assert.equal(result.output.confidence, 'high');
  assert.equal(calls.length, 1);
  assert.equal(
    calls[0]?.url,
    'http://agents-test.local:8000/agents/spreadsheet-analysis/run'
  );
  assert.equal(calls[0]?.init.method, 'POST');
  assert.equal(
    (calls[0]?.init.headers as Record<string, string>)['X-Request-Id'],
    'req-spreadsheet-1'
  );
  assert.equal(JSON.parse(String(calls[0]?.init.body)).request_id, 'req-spreadsheet-1');
});

test('runSpreadsheetAgent returns null on invalid response payload', async () => {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ invalid: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  const result = await runSpreadsheetAgent(baseRequest());
  assert.equal(result, null);
});

test('runSpreadsheetAgent returns null on HTTP error', async () => {
  globalThis.fetch = (async () =>
    new Response('Internal Server Error', {
      status: 500,
      headers: { 'Content-Type': 'text/plain' },
    })) as typeof fetch;

  const result = await runSpreadsheetAgent(baseRequest());
  assert.equal(result, null);
});

test('runSpreadsheetAgent handles CSV attachment mimeType', async () => {
  process.env.AGENT_BASE_URL = 'http://agents-test.local:8000';
  const calls: { url: string; init: RequestInit }[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return new Response(
      JSON.stringify({
        output: {
          success: true,
          message: 'Análise completa.',
          rowCount: 50,
          columnCount: 3,
          columns: ['data', 'produto', 'quantidade'],
          dataPoints: [],
          insights: [],
          suggestions: [],
          availableSheets: [],
          confidence: 'medium',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const csvRequest: SpreadsheetAgentRequest = {
    ...baseRequest(),
    input: {
      userQuestion: 'Resumo da planilha',
      target: {
        attachmentId: '22222222-2222-4222-8222-222222222222',
        originalName: 'dados.csv',
        mimeType: 'text/csv',
        base64Content: 'ZGF0YSxwcm9kdXRv',
      },
    },
  };

  const result = await runSpreadsheetAgent(csvRequest);

  assert.ok(result);
  assert.equal(result.output.success, true);
  const body = JSON.parse(String(calls[0]?.init.body));
  assert.equal(body.input.target.mimeType, 'text/csv');
  assert.equal(body.input.target.originalName, 'dados.csv');
});
