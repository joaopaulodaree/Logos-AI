import { AgentCallError, agentTimeoutMs, callAgent } from './agent-gateway.js';
import {
  spreadsheetAgentResponseSchema,
  type SpreadsheetAgentRequest,
  type SpreadsheetAgentResponse,
} from '../tools/spreadsheet-agent.schema.js';

const TIMEOUT_MS = agentTimeoutMs('SPREADSHEET_AGENT_TIMEOUT_MS', 60_000);

export async function runSpreadsheetAgent(
  request: SpreadsheetAgentRequest,
  signal?: AbortSignal
): Promise<SpreadsheetAgentResponse | null> {
  try {
    return await callAgent(
      '/agents/spreadsheet-analysis/run',
      request.request_id,
      request,
      spreadsheetAgentResponseSchema,
      { timeoutMs: TIMEOUT_MS, signal }
    );
  } catch (err) {
    if (err instanceof AgentCallError) {
      console.warn('spreadsheet_agent failed', {
        requestId: request.request_id,
        code: err.code,
        cause: err.agentCause,
      });
      return null;
    }
    throw err;
  }
}
