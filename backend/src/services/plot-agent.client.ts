import { callAgent, AgentCallError, agentTimeoutMs } from './agent-gateway.js';
import {
  plotAgentResponseSchema,
  type PlotAgentRequest,
  type PlotAgentResponse,
} from '../tools/generate-plot.schema.js';

const TIMEOUT_MS = agentTimeoutMs('PLOT_AGENT_TIMEOUT_MS', 30_000);

function buildErrorResponse(
  code: 'AGENT_UNAVAILABLE' | 'VALIDATION_FAILED',
  cause: string,
  message: string
): PlotAgentResponse {
  return {
    status: 'error',
    message,
    error: { code, cause, recoverable: true },
  };
}

export async function runPlotAgent(
  request: PlotAgentRequest,
  signal?: AbortSignal
): Promise<PlotAgentResponse> {
  try {
    return await callAgent('/agents/plot/run', request.request_id, request, plotAgentResponseSchema, { timeoutMs: TIMEOUT_MS, signal });
  } catch (err) {
    if (err instanceof AgentCallError) {
      if (err.code === 'TIMEOUT' || err.code === 'NETWORK' || err.code === 'HTTP_ERROR') {
        return buildErrorResponse('AGENT_UNAVAILABLE', err.agentCause, 'Nao foi possivel gerar o grafico agora.');
      }
      return buildErrorResponse('VALIDATION_FAILED', err.agentCause, 'A resposta do gerador de graficos veio incompleta.');
    }
    throw err;
  }
}
