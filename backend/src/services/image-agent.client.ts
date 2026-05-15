import {
  imageAgentResponseSchema,
  type ImageAgentRequest,
  type ImageAgentResponse,
} from '../tools/image-agent.schema.js';

const DEFAULT_IMAGE_AGENT_BASE_URL = 'http://localhost:8000';
const DEFAULT_IMAGE_AGENT_TIMEOUT_MS = 30_000;

function readPositiveInt(value: string | undefined, fallback: number) {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError';
}

function getImageAgentUrl() {
  const baseUrl = (process.env.IMAGE_AGENT_BASE_URL ?? DEFAULT_IMAGE_AGENT_BASE_URL).trim();
  return `${baseUrl.replace(/\/+$/, '')}/agents/image-search/run`;
}

export async function runImageAgent(
  request: ImageAgentRequest,
  signal?: AbortSignal
): Promise<ImageAgentResponse | null> {
  const timeoutMs = readPositiveInt(
    process.env.IMAGE_AGENT_TIMEOUT_MS,
    DEFAULT_IMAGE_AGENT_TIMEOUT_MS
  );
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const fetchSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

  let response: Response;
  try {
    response = await fetch(getImageAgentUrl(), {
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
    console.warn('image_agent request failed', {
      requestId: request.request_id,
      timedOut,
    });
    return null;
  }

  if (!response.ok) {
    console.warn('image_agent returned non-2xx', {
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

  const parsed = imageAgentResponseSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}
