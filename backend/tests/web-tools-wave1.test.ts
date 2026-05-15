import test from 'node:test';
import assert from 'node:assert/strict';

import { webSearchTool } from '../src/tools/web.tools.js';

const originalFetch = globalThis.fetch;
const originalBaseUrl = process.env.WEB_AGENT_BASE_URL;

function restoreEnv() {
  globalThis.fetch = originalFetch;

  if (originalBaseUrl === undefined) delete process.env.WEB_AGENT_BASE_URL;
  else process.env.WEB_AGENT_BASE_URL = originalBaseUrl;
}

test.afterEach(restoreEnv);

test('web_search chama o agente Python e retorna a resposta', async () => {
  process.env.WEB_AGENT_BASE_URL = 'http://web-agent.test';

  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        operation: 'search',
        output: {
          success: true,
          message: 'from-agent',
          query: 'openai',
          provider: 'brave',
          results: [
            {
              title: 'OpenAI',
              url: 'https://openai.com',
            },
          ],
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  const output = await webSearchTool.execute?.({ query: 'openai', count: 1 }, {} as never);

  assert.equal(output?.success, true);
  assert.equal(output?.message, 'from-agent');
  assert.equal(output?.results.length, 1);
});

test('web_search retorna erro quando agente retorna payload invalido', async () => {
  process.env.WEB_AGENT_BASE_URL = 'http://web-agent.test';

  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ invalid: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  const output = await webSearchTool.execute?.({ query: 'openai', count: 1 }, {} as never);

  assert.equal(output?.success, false);
  assert.match(output?.message ?? '', /indisponivel/i);
  assert.equal(output?.results.length, 0);
});

test('web_search retorna erro quando agente esta inacessivel', async () => {
  process.env.WEB_AGENT_BASE_URL = 'http://web-agent.test';

  globalThis.fetch = (async () => {
    throw new TypeError('fetch failed');
  }) as typeof fetch;

  const output = await webSearchTool.execute?.({ query: 'openai', count: 1 }, {} as never);

  assert.equal(output?.success, false);
  assert.ok(typeof output?.message === 'string' && output.message.length > 0);
});
