import {
  weatherAgentResponseSchema,
  type WeatherAgentRequest,
  type WeatherAgentResponse,
} from '../tools/weather-agent.schema.js';

const DEFAULT_WEATHER_AGENT_BASE_URL = 'http://localhost:8000';
const DEFAULT_WEATHER_AGENT_TIMEOUT_MS = 15_000;

function readPositiveInt(value: string | undefined, fallback: number) {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError';
}

function getWeatherAgentUrl() {
  const baseUrl = (process.env.WEATHER_AGENT_BASE_URL ?? DEFAULT_WEATHER_AGENT_BASE_URL).trim();
  return `${baseUrl.replace(/\/+$/, '')}/agents/weather/run`;
}

export async function runWeatherAgent(
  request: WeatherAgentRequest,
  signal?: AbortSignal
): Promise<WeatherAgentResponse | null> {
  const timeoutMs = readPositiveInt(
    process.env.WEATHER_AGENT_TIMEOUT_MS,
    DEFAULT_WEATHER_AGENT_TIMEOUT_MS
  );
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const fetchSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

  let response: Response;
  try {
    response = await fetch(getWeatherAgentUrl(), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Request-Id': request.request_id,
      },
      body: JSON.stringify(request),
      signal: fetchSignal,
    });
  } catch (error) {
    const timedOut = timeoutSignal.aborted || isAbortError(error);
    console.warn('weather_agent request failed', {
      requestId: request.request_id,
      timedOut,
    });
    return null;
  }

  if (!response.ok) {
    console.warn('weather_agent returned non-2xx', {
      requestId: request.request_id,
      status: response.status,
    });
    return null;
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return null;
  }

  const parsed = weatherAgentResponseSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}
