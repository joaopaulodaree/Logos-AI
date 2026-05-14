import test from 'node:test';
import assert from 'node:assert/strict';

import { runPlotAgent } from '../src/services/plot-agent.client.js';
import type { PlotAgentRequest } from '../src/tools/generate-plot.schema.js';

const originalFetch = globalThis.fetch;
const originalBaseUrl = process.env.PLOT_AGENT_BASE_URL;
const originalTimeoutMs = process.env.PLOT_AGENT_TIMEOUT_MS;

function createRequest(): PlotAgentRequest {
  return {
    request_id: 'req-1',
    chat_id: 'chat-1',
    user_id: 'user-1',
    locale: 'pt-BR',
    prompt: 'grafico de vendas',
    conversation_context: [],
    attachments: [],
    limits: {
      maxInputBytes: 1_000_000,
      maxRows: 1_000,
      maxPngBytes: 1_000_000,
    },
  };
}

function installFetchMock(fetchMock: typeof fetch) {
  globalThis.fetch = fetchMock;
}

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalBaseUrl === undefined) {
    delete process.env.PLOT_AGENT_BASE_URL;
  } else {
    process.env.PLOT_AGENT_BASE_URL = originalBaseUrl;
  }

  if (originalTimeoutMs === undefined) {
    delete process.env.PLOT_AGENT_TIMEOUT_MS;
  } else {
    process.env.PLOT_AGENT_TIMEOUT_MS = originalTimeoutMs;
  }
});

test('runPlotAgent posts request and returns validated success response', async () => {
  process.env.PLOT_AGENT_BASE_URL = 'http://plot-agent.test';
  const calls: { url: string; init: RequestInit }[] = [];

  installFetchMock((async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return new Response(
      JSON.stringify({
        status: 'ready',
        message: 'Grafico gerado.',
        title: 'Vendas',
        png_base64: Buffer.from('png').toString('base64'),
        mime_type: 'image/png',
        width: 640,
        height: 480,
        size_bytes: 3,
        plot: { chartType: 'bar', x: 'mes', y: 'vendas' },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch);

  const result = await runPlotAgent(createRequest());

  assert.equal(result.status, 'ready');
  assert.equal(result.title, 'Vendas');
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.url, 'http://plot-agent.test/agents/plot/run');
  assert.equal(calls[0]?.init.method, 'POST');
  assert.equal((calls[0]?.init.headers as Record<string, string>)['X-Request-Id'], 'req-1');
  assert.equal(JSON.parse(String(calls[0]?.init.body)).request_id, 'req-1');
});

test('runPlotAgent returns structured agent error response', async () => {
  installFetchMock((async () =>
    new Response(
      JSON.stringify({
        status: 'error',
        message: 'Nao encontrei dados.',
        error: {
          code: 'NO_DATA',
          cause: 'No tabular data found.',
          recoverable: true,
          clarificationPrompt: 'Envie dados tabulares.',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch);

  const result = await runPlotAgent(createRequest());

  assert.equal(result.status, 'error');
  assert.equal(result.error.code, 'NO_DATA');
  assert.equal(result.error.recoverable, true);
});

test('runPlotAgent maps timeout to recoverable AGENT_UNAVAILABLE', async () => {
  process.env.PLOT_AGENT_TIMEOUT_MS = '1';
  installFetchMock((async (_input: RequestInfo | URL, init?: RequestInit) => {
    await new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new DOMException('Aborted', 'AbortError'));
      });
    });
    throw new Error('unreachable');
  }) as typeof fetch);

  const result = await runPlotAgent(createRequest());

  assert.equal(result.status, 'error');
  assert.equal(result.error.code, 'AGENT_UNAVAILABLE');
  assert.equal(result.error.recoverable, true);
  assert.match(result.error.cause, /timed out/i);
});

test('runPlotAgent maps malformed response to recoverable VALIDATION_FAILED', async () => {
  installFetchMock((async () =>
    new Response(JSON.stringify({ status: 'ready', message: 'missing fields' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch);

  const result = await runPlotAgent(createRequest());

  assert.equal(result.status, 'error');
  assert.equal(result.error.code, 'VALIDATION_FAILED');
  assert.equal(result.error.recoverable, true);
});
