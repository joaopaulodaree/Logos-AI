import test from 'node:test';
import assert from 'node:assert/strict';

import { runWeatherAgent } from '../src/services/weather-agent.client.js';
import type { WeatherAgentRequest } from '../src/tools/weather-agent.schema.js';

const originalFetch = globalThis.fetch;
const originalBaseUrl = process.env.WEATHER_AGENT_BASE_URL;
const originalTimeout = process.env.WEATHER_AGENT_TIMEOUT_MS;

function baseRequest(): WeatherAgentRequest {
  return {
    request_id: 'req-weather-1',
    input: {
      location: 'Sao Paulo',
    },
  };
}

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalBaseUrl === undefined) delete process.env.WEATHER_AGENT_BASE_URL;
  else process.env.WEATHER_AGENT_BASE_URL = originalBaseUrl;
  if (originalTimeout === undefined) delete process.env.WEATHER_AGENT_TIMEOUT_MS;
  else process.env.WEATHER_AGENT_TIMEOUT_MS = originalTimeout;
});

test('runWeatherAgent posts request and returns validated response', async () => {
  process.env.WEATHER_AGENT_BASE_URL = 'http://weather-agent.test';
  const calls: { url: string; init: RequestInit }[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return new Response(
      JSON.stringify({
        output: {
          temperature: 24,
          feelsLike: 25,
          humidity: 80,
          windSpeed: 10,
          windGust: 15,
          conditions: 'Clear sky',
          location: 'Sao Paulo',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const result = await runWeatherAgent(baseRequest());
  assert.ok(result);
  assert.equal(calls[0]?.url, 'http://weather-agent.test/agents/weather/run');
});

test('runWeatherAgent returns null on invalid payload', async () => {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ invalid: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  const result = await runWeatherAgent(baseRequest());
  assert.equal(result, null);
});
