import {
  plotAgentResponseSchema,
  type PlotAgentRequest,
  type PlotAgentResponse,
} from '../tools/generate-plot.schema.js';

const DEFAULT_PLOT_AGENT_BASE_URL = 'http://localhost:8000';
const DEFAULT_PLOT_AGENT_TIMEOUT_MS = 30_000;

function readPositiveInt(value: string | undefined, fallback: number) {
  if (!value) return fallback;

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function buildErrorResponse(
  code: 'AGENT_UNAVAILABLE' | 'VALIDATION_FAILED',
  cause: string,
  message: string
): PlotAgentResponse {
  return {
    status: 'error',
    message,
    error: {
      code,
      cause,
      recoverable: true,
    },
  };
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError';
}

function getPlotAgentUrl() {
  const baseUrl = (process.env.PLOT_AGENT_BASE_URL ?? DEFAULT_PLOT_AGENT_BASE_URL).trim();
  return `${baseUrl.replace(/\/+$/, '')}/agents/plot/run`;
}

export async function runPlotAgent(
  request: PlotAgentRequest,
  signal?: AbortSignal
): Promise<PlotAgentResponse> {
  const timeoutMs = readPositiveInt(process.env.PLOT_AGENT_TIMEOUT_MS, DEFAULT_PLOT_AGENT_TIMEOUT_MS);
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const fetchSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

  let response: Response;
  try {
    response = await fetch(getPlotAgentUrl(), {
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
    return buildErrorResponse(
      'AGENT_UNAVAILABLE',
      timedOut ? 'Plot agent request timed out.' : 'Plot agent request failed.',
      'Nao foi possivel gerar o grafico agora.'
    );
  }

  if (!response.ok) {
    return buildErrorResponse(
      'AGENT_UNAVAILABLE',
      `Plot agent returned HTTP ${response.status}.`,
      'Nao foi possivel gerar o grafico agora.'
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return buildErrorResponse(
      'VALIDATION_FAILED',
      'Plot agent returned invalid JSON.',
      'A resposta do gerador de graficos veio em formato invalido.'
    );
  }

  const parsed = plotAgentResponseSchema.safeParse(payload);
  if (!parsed.success) {
    return buildErrorResponse(
      'VALIDATION_FAILED',
      'Plot agent response failed schema validation.',
      'A resposta do gerador de graficos veio incompleta.'
    );
  }

  return parsed.data;
}
