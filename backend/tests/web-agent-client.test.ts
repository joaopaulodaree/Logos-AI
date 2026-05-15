import test from 'node:test';
import assert from 'node:assert/strict';

import { runWebAgent } from '../src/services/web-agent.client.js';
import type { WebAgentRequest } from '../src/tools/web-agent.schema.js';

const originalFetch = globalThis.fetch;
const originalBaseUrl = process.env.WEB_AGENT_BASE_URL;
const originalTimeout = process.env.WEB_AGENT_TIMEOUT_MS;

function installFetchMock(fetchMock: typeof fetch) {
  globalThis.fetch = fetchMock;
}

function baseSearchRequest(): WebAgentRequest {
  return {
    operation: 'search',
    request_id: 'req-web-1',
    input: {
      query: 'latest ai news',
      count: 3,
    },
  };
}

test.afterEach(() => {
  globalThis.fetch = originalFetch;

  if (originalBaseUrl === undefined) {
    delete process.env.WEB_AGENT_BASE_URL;
  } else {
    process.env.WEB_AGENT_BASE_URL = originalBaseUrl;
  }

  if (originalTimeout === undefined) {
    delete process.env.WEB_AGENT_TIMEOUT_MS;
  } else {
    process.env.WEB_AGENT_TIMEOUT_MS = originalTimeout;
  }
});

test('runWebAgent posts request to default web endpoint and returns validated response', async () => {
  process.env.WEB_AGENT_BASE_URL = 'http://web-agent.test';
  const calls: { url: string; init: RequestInit }[] = [];

  installFetchMock((async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return new Response(
      JSON.stringify({
        operation: 'search',
        output: {
          success: true,
          message: 'ok',
          query: 'latest ai news',
          provider: 'brave',
          results: [
            {
              title: 'T1',
              url: 'https://example.com',
              snippet: 'S1',
            },
          ],
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch);

  const result = await runWebAgent(baseSearchRequest());

  assert.ok(result);
  assert.equal(result?.operation, 'search');
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.url, 'http://web-agent.test/agents/web/run');
  assert.equal(calls[0]?.init.method, 'POST');
  assert.equal((calls[0]?.init.headers as Record<string, string>)['X-Request-Id'], 'req-web-1');
});

test('runWebAgent returns null on response operation mismatch', async () => {
  installFetchMock((async () =>
    new Response(
      JSON.stringify({
        operation: 'extract',
        output: {
          success: true,
          message: 'ok',
          url: 'https://example.com',
          truncated: false,
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch);

  const result = await runWebAgent(baseSearchRequest());
  assert.equal(result, null);
});

