import { callAgent, AgentCallError, agentTimeoutMs } from './agent-gateway.js';
import {
  weatherAgentResponseSchema,
  type WeatherAgentRequest,
  type WeatherAgentResponse,
} from '../tools/weather-agent.schema.js';

const TIMEOUT_MS = agentTimeoutMs('WEATHER_AGENT_TIMEOUT_MS', 15_000);

export async function runWeatherAgent(
  request: WeatherAgentRequest,
  signal?: AbortSignal
): Promise<WeatherAgentResponse | null> {
  try {
    return await callAgent('/agents/weather/run', request.request_id, request, weatherAgentResponseSchema, { timeoutMs: TIMEOUT_MS, signal });
  } catch (err) {
    if (err instanceof AgentCallError) {
      console.warn('weather_agent failed', { requestId: request.request_id, code: err.code, cause: err.agentCause });
      return null;
    }
    throw err;
  }
}
