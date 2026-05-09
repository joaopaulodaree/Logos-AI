import { generatedDashboardToolResultSchema } from '../tools/generate-dashboard.schema.js';
import type { GeneratedDashboardToolResult } from './generated-dashboard.types.js';

type ReplayLogTurn = {
  label: string;
  prompt: string;
  error?: string;
  toolCalls: Array<{
    name?: string;
    result?: string;
  }>;
};

type ReplayLog = {
  generatedAt: string;
  scenario: {
    id: string;
    description: string;
  };
  turns: ReplayLogTurn[];
};

export type GenerateDashboardReplayReport = {
  generatedAt: string;
  scenarios: Array<{
    id: string;
    description: string;
    turns: Array<{
      label: string;
      prompt: string;
      artifact?: GeneratedDashboardToolResult;
      error?: string;
    }>;
  }>;
};

export function buildGenerateDashboardReplayReport(
  replayLogs: ReplayLog[]
): GenerateDashboardReplayReport {
  const generatedAt = new Date().toISOString();

  return {
    generatedAt,
    scenarios: replayLogs.map((log) => ({
      id: log.scenario.id,
      description: log.scenario.description,
      turns: log.turns.map((turn) => {
        const artifact = extractGeneratedDashboardArtifact(turn);

        return {
          label: turn.label,
          prompt: turn.prompt,
          artifact,
          error: artifact ? undefined : turn.error ?? 'Turno nao gerou artifact generate_dashboard.',
        };
      }),
    })),
  };
}

function extractGeneratedDashboardArtifact(turn: ReplayLogTurn) {
  const dashboardTool = turn.toolCalls.find(
    (toolCall) => toolCall.name === 'generate_dashboard' && toolCall.result
  );

  if (!dashboardTool?.result) {
    return undefined;
  }

  try {
    return generatedDashboardToolResultSchema.parse(JSON.parse(dashboardTool.result));
  } catch {
    return undefined;
  }
}
