import test from 'node:test';
import assert from 'node:assert/strict';

import { webSearchTool } from '../src/tools/web.tools.js';

const originalFetch = globalThis.fetch;
const originalAgentEnabled = process.env.AGENT_WEB_ENABLED;
const originalFallback = process.env.AGENT_WEB_FALLBACK_LEGACY;
const originalBaseUrl = process.env.WEB_AGENT_BASE_URL;
const originalBraveKey = process.env.BRAVE_SEARCH_API_KEY;
const originalProvider = process.env.WEB_SEARCH_PROVIDER;

function restoreEnv() {
  globalThis.fetch = originalFetch;

  if (originalAgentEnabled === undefined) delete process.env.AGENT_WEB_ENABLED;
  else process.env.AGENT_WEB_ENABLED = originalAgentEnabled;

  if (originalFallback === undefined) delete process.env.AGENT_WEB_FALLBACK_LEGACY;
  else process.env.AGENT_WEB_FALLBACK_LEGACY = originalFallback;

  if (originalBaseUrl === undefined) delete process.env.WEB_AGENT_BASE_URL;
  else process.env.WEB_AGENT_BASE_URL = originalBaseUrl;

  if (originalBraveKey === undefined) delete process.env.BRAVE_SEARCH_API_KEY;
  else process.env.BRAVE_SEARCH_API_KEY = originalBraveKey;

  if (originalProvider === undefined) delete process.env.WEB_SEARCH_PROVIDER;
  else process.env.WEB_SEARCH_PROVIDER = originalProvider;
}

test.afterEach(restoreEnv);

test('web_search uses agent response when AGENT_WEB_ENABLED=true', async () => {
  process.env.AGENT_WEB_ENABLED = 'true';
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

test('web_search falls back to legacy when agent payload is invalid and fallback enabled', async () => {
  process.env.AGENT_WEB_ENABLED = 'true';
  process.env.AGENT_WEB_FALLBACK_LEGACY = 'true';
  process.env.WEB_AGENT_BASE_URL = 'http://web-agent.test';
  process.env.WEB_SEARCH_PROVIDER = 'brave';
  delete process.env.BRAVE_SEARCH_API_KEY;

  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ invalid: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  const output = await webSearchTool.execute?.({ query: 'openai', count: 1 }, {} as never);

  assert.equal(output?.success, false);
  assert.match(output?.message ?? '', /BRAVE_SEARCH_API_KEY nao configurada/i);
  assert.equal(output?.query, 'openai');
});

test('web_search does not fallback when fallback is disabled', async () => {
  process.env.AGENT_WEB_ENABLED = 'true';
  process.env.AGENT_WEB_FALLBACK_LEGACY = 'false';
  process.env.WEB_AGENT_BASE_URL = 'http://web-agent.test';

  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ invalid: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  const output = await webSearchTool.execute?.({ query: 'openai', count: 1 }, {} as never);

  assert.equal(output?.success, false);
  assert.match(output?.message ?? '', /fallback legado desativado/i);
  assert.equal(output?.results.length, 0);
});

