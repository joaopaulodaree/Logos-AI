import {
  webAgentResponseSchema,
  type WebAgentRequest,
  type WebAgentResponse,
} from '../tools/web-agent.schema.js';

const DEFAULT_WEB_AGENT_BASE_URL = 'http://localhost:8000';
const DEFAULT_WEB_AGENT_TIMEOUT_MS = 20_000;

function readPositiveInt(value: string | undefined, fallback: number) {
  if (!value) return fallback;

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError';
}

function getWebAgentUrl() {
  const baseUrl = (process.env.WEB_AGENT_BASE_URL ?? DEFAULT_WEB_AGENT_BASE_URL).trim();
  return `${baseUrl.replace(/\/+$/, '')}/agents/web/run`;
}

export async function runWebAgent(
  request: WebAgentRequest,
  signal?: AbortSignal
): Promise<WebAgentResponse | null> {
  const timeoutMs = readPositiveInt(process.env.WEB_AGENT_TIMEOUT_MS, DEFAULT_WEB_AGENT_TIMEOUT_MS);
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const fetchSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

  let response: Response;
  try {
    response = await fetch(getWebAgentUrl(), {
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
    console.warn('web_agent request failed', {
      requestId: request.request_id,
      operation: request.operation,
      timedOut,
    });
    return null;
  }

  if (!response.ok) {
    console.warn('web_agent returned non-2xx', {
      requestId: request.request_id,
      operation: request.operation,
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

  const parsed = webAgentResponseSchema.safeParse(payload);
  if (!parsed.success) {
    return null;
  }

  if (parsed.data.operation !== request.operation) {
    return null;
  }

  return parsed.data;
}
