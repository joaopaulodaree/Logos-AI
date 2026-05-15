import test from 'node:test';
import assert from 'node:assert/strict';

import { runBrowserAgent } from '../src/services/browser-agent.client.js';
import type { BrowserAgentRequest } from '../src/tools/browser-agent.schema.js';

const originalFetch = globalThis.fetch;
const originalBaseUrl = process.env.BROWSER_AGENT_BASE_URL;
const originalTimeout = process.env.BROWSER_AGENT_TIMEOUT_MS;

function baseRequest(): BrowserAgentRequest {
  return {
    request_id: 'req-browser-1',
    input: {
      url: 'https://example.com',
    },
  };
}

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalBaseUrl === undefined) delete process.env.BROWSER_AGENT_BASE_URL;
  else process.env.BROWSER_AGENT_BASE_URL = originalBaseUrl;
  if (originalTimeout === undefined) delete process.env.BROWSER_AGENT_TIMEOUT_MS;
  else process.env.BROWSER_AGENT_TIMEOUT_MS = originalTimeout;
});

test('runBrowserAgent posts request and returns validated response', async () => {
  process.env.BROWSER_AGENT_BASE_URL = 'http://browser-agent.test';
  const calls: { url: string; init: RequestInit }[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return new Response(
      JSON.stringify({
        output: {
          success: true,
          message: 'ok',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const result = await runBrowserAgent(baseRequest());
  assert.ok(result);
  assert.equal(calls[0]?.url, 'http://browser-agent.test/agents/browser/run');
});

test('runBrowserAgent returns null on invalid payload', async () => {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ invalid: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  const result = await runBrowserAgent(baseRequest());
  assert.equal(result, null);
});
