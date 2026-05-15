import test from 'node:test';
import assert from 'node:assert/strict';

import { runImageAgent } from '../src/services/image-agent.client.js';
import type { ImageAgentRequest } from '../src/tools/image-agent.schema.js';

const originalFetch = globalThis.fetch;
const originalBaseUrl = process.env.IMAGE_AGENT_BASE_URL;
const originalTimeout = process.env.IMAGE_AGENT_TIMEOUT_MS;

function baseRequest(): ImageAgentRequest {
  return {
    request_id: 'req-image-1',
    input: {
      userQuestion: 'quem aparece na imagem?',
      target: {
        attachmentId: '11111111-1111-4111-8111-111111111111',
        originalName: 'photo.png',
        mimeType: 'image/png',
        base64Content: 'aGVsbG8=',
      },
    },
  };
}

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalBaseUrl === undefined) delete process.env.IMAGE_AGENT_BASE_URL;
  else process.env.IMAGE_AGENT_BASE_URL = originalBaseUrl;
  if (originalTimeout === undefined) delete process.env.IMAGE_AGENT_TIMEOUT_MS;
  else process.env.IMAGE_AGENT_TIMEOUT_MS = originalTimeout;
});

test('runImageAgent posts request and returns validated response', async () => {
  process.env.IMAGE_AGENT_BASE_URL = 'http://image-agent.test';
  const calls: { url: string; init: RequestInit }[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return new Response(
      JSON.stringify({
        output: {
          success: true,
          message: 'ok',
          target: {
            attachmentId: '11111111-1111-4111-8111-111111111111',
            originalName: 'photo.png',
            mimeType: 'image/png',
          },
          hypotheses: [],
          queries: [],
          searches: [],
          extracts: [],
          sources: [],
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const result = await runImageAgent(baseRequest());
  assert.ok(result);
  assert.equal(calls[0]?.url, 'http://image-agent.test/agents/image-search/run');
  assert.equal((calls[0]?.init.headers as Record<string, string>)['X-Request-Id'], 'req-image-1');
});

test('runImageAgent returns null on invalid payload', async () => {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ invalid: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  const result = await runImageAgent(baseRequest());
  assert.equal(result, null);
});
