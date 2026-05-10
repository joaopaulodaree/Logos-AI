import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { initializeDatabase, db } from '../src/database/db.js';
import { createAttachment, linkAttachmentsToMessage } from '../src/services/attachments.repository.js';
import { processUploadBuffer } from '../src/services/file-processing.service.js';
import { streamAgentReplyWithTools } from '../src/services/ai.service.js';
import { buildGeneratedDashboardExport } from '../src/services/generated-dashboard-export.service.js';
import { persistGeneratedDashboardArtifacts } from '../src/services/generated-dashboard-persistence.service.js';
import { getGeneratedDashboardArtifactForExport } from '../src/services/generated-dashboard-persistence.service.js';
import { buildGenerateDashboardReplayReport } from '../src/services/generate-dashboard-replay-report.service.js';
import type {
  GeneratedDashboardExportTarget,
  GeneratedDashboardToolResult,
} from '../src/services/generated-dashboard.types.js';

type ScenarioTurn = {
  label: string;
  prompt: string;
  attachments?: string[];
  inlineDataFile?: string;
  inlinePlacement?: 'before' | 'after';
};

type ScenarioDefinition = {
  id: string;
  description: string;
  turns: ScenarioTurn[];
};

type ReplayLogTurn = {
  label: string;
  prompt: string;
  error?: string;
  userMessageId: string;
  attachmentIds: string[];
  assistantText: string;
  toolCalls: Array<{
    id: string;
    name?: string;
    args: string;
    result?: string;
  }>;
  persistedArtifacts: Array<{
    format: string;
    scope: string;
    fileName: string;
    endpoint: string;
  }>;
};

const repoRoot = path.resolve(process.cwd(), '..');
const scenariosDir = path.resolve(
  repoRoot,
  '.specs',
  'features',
  'generate-dashboard',
  'scenarios'
);
const logsDir = path.resolve(
  repoRoot,
  '.specs',
  'features',
  'generate-dashboard',
  'replay-logs'
);
const frontendReplayDir = path.resolve(
  repoRoot,
  'frontend',
  'public',
  'generate-dashboard-replay'
);
const frontendReplayExportsDir = path.join(frontendReplayDir, 'exports');
const replayUserEmail = 'generate-dashboard-replay@local';
const replayUserName = 'generate-dashboard-replay';

async function main() {
  await initializeDatabase();
  mkdirSync(logsDir, { recursive: true });

  const args = process.argv.slice(2);
  const all = args.includes('--all');
  const list = args.includes('--list');
  const scenarioArgIndex = args.findIndex((arg) => arg === '--scenario');
  const scenarioId = scenarioArgIndex >= 0 ? args[scenarioArgIndex + 1] : undefined;

  const scenarioFiles = getScenarioFiles();
  if (list) {
    for (const file of scenarioFiles) {
      const scenario = readScenario(file);
      console.log(`${scenario.id} - ${scenario.description}`);
    }
    return;
  }

  const targets = all
    ? scenarioFiles
    : [resolveScenarioFile(scenarioId ?? 'attached-top-10-country-pie')];

  const replayLogs: Awaited<ReturnType<typeof runScenario>>[] = [];

  for (const file of targets) {
    const scenario = readScenario(file);
    const replayLog = await runScenario(scenario);
    replayLogs.push(replayLog);
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const logPath = path.join(logsDir, `${scenario.id}-${timestamp}.json`);
    writeFileSync(logPath, JSON.stringify(replayLog, null, 2), 'utf8');
    console.log(`Replay salvo em: ${logPath}`);
  }

  writeFrontendReplayReport(replayLogs);
}

function getScenarioFiles() {
  return [
    'attached-top-10-country-pie.json',
    'inline-name-initial-bar.json',
    'inline-name-initial-bar-retry.json',
    'attached-10000-top-10-country-pie.json',
    'attached-10000-one-of-each-country-dashboard.json',
  ]
    .map((file) => path.join(scenariosDir, file));
}

function resolveScenarioFile(id: string) {
  const filePath = path.join(scenariosDir, `${id}.json`);
  return filePath;
}

function readScenario(filePath: string): ScenarioDefinition {
  return JSON.parse(readFileSync(filePath, 'utf8')) as ScenarioDefinition;
}

async function runScenario(scenario: ScenarioDefinition) {
  const userId = await ensureReplayUser();
  const chatId = await createReplayChat(userId, scenario.id);
  const messages: Array<{ id: string; role: 'system' | 'user' | 'assistant'; content: string }> = [];
  const turns: ReplayLogTurn[] = [];

  for (const turn of scenario.turns) {
    const attachmentIds: string[] = [];
    const expandedPrompt = buildTurnPrompt(turn);
    const userMessageId = await insertMessage(chatId, 'user', expandedPrompt);

    if (turn.attachments && turn.attachments.length > 0) {
      for (const attachmentPath of turn.attachments) {
        const attachmentId = await attachFixture(chatId, userId, attachmentPath);
        attachmentIds.push(attachmentId);
      }
      await linkAttachmentsToMessage(chatId, userId, userMessageId, attachmentIds);
    }

    messages.push({
      id: userMessageId,
      role: 'user',
      content: expandedPrompt,
    });

    const toolCalls: ReplayLogTurn['toolCalls'] = [];
    let assistantText = '';
    let turnError: string | undefined;

    try {
      await streamAgentReplyWithTools(
        messages,
        {
          onTextChunk: (text) => {
            assistantText += text;
          },
          onToolCallStart: (toolCallId, toolCallName) => {
            toolCalls.push({
              id: toolCallId,
              name: toolCallName,
              args: '',
            });
          },
          onToolCallArgs: (toolCallId, delta) => {
            const tool = toolCalls.find((entry) => entry.id === toolCallId);
            if (tool) {
              tool.args += delta;
            }
          },
          onToolCallEnd: () => {},
          onToolCallResult: (toolCallId, content) => {
            const tool = toolCalls.find((entry) => entry.id === toolCallId);
            if (tool) {
              tool.result = content;
            }
          },
        },
        { chatId, userId }
      );
    } catch (error) {
      turnError = error instanceof Error ? error.message : String(error);
      assistantText ||= `[erro no replay] ${turnError}`;
    }

    const assistantMessageId = await insertMessage(chatId, 'assistant', assistantText || '[sem texto]');
    messages.push({
      id: assistantMessageId,
      role: 'assistant',
      content: assistantText || '[sem texto]',
    });

    const persistedArtifacts: ReplayLogTurn['persistedArtifacts'] = [];
    for (const tool of toolCalls) {
      if (tool.name !== 'generate_dashboard' || !tool.result) continue;

      try {
        const payload = JSON.parse(tool.result);
        const persisted = await persistGeneratedDashboardArtifacts({
          chatId,
          userId,
          messageId: assistantMessageId,
          toolCallId: tool.id,
          payload,
        });
        await writeStaticReplayExports(chatId, userId, persisted.payload, persisted.artifacts);
        tool.result = JSON.stringify(persisted.payload);
        persistedArtifacts.push(
          ...persisted.artifacts.map((artifact) => ({
            format: artifact.format,
            scope: artifact.scope,
            fileName: artifact.fileName,
            endpoint: artifact.endpoint,
          }))
        );
      } catch (error) {
        persistedArtifacts.push({
          format: 'error',
          scope: 'error',
          fileName: error instanceof Error ? error.message : String(error),
          endpoint: '',
        });
      }
    }

    turns.push({
      label: turn.label,
      prompt: expandedPrompt,
      error: turnError,
      userMessageId,
      attachmentIds,
      assistantText,
      toolCalls,
      persistedArtifacts,
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    scenario,
    chatId,
    turns,
  };
}

function buildTurnPrompt(turn: ScenarioTurn) {
  const inlinePath = turn.inlineDataFile
    ? path.resolve(repoRoot, turn.inlineDataFile)
    : null;
  const inlineData = inlinePath ? readFileSync(inlinePath, 'utf8').trim() : '';

  if (!inlineData) {
    return turn.prompt;
  }

  return turn.inlinePlacement === 'before'
    ? `${inlineData}\n\n${turn.prompt}`
    : `${turn.prompt}\n\n${inlineData}`;
}

async function ensureReplayUser() {
  const existing = await db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get<{ id: string }>(replayUserEmail);

  if (existing?.id) {
    return existing.id;
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  await db
    .prepare(
      'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
    )
    .run(id, replayUserName, replayUserEmail, 'replay-no-login', now);

  return id;
}

async function createReplayChat(userId: string, scenarioId: string) {
  const chatId = randomUUID();
  const now = new Date().toISOString();
  await db
    .prepare(
      'INSERT INTO chats (id, user_id, project_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(chatId, userId, null, `Replay ${scenarioId}`, now, now);
  return chatId;
}

async function insertMessage(
  chatId: string,
  role: 'user' | 'assistant',
  content: string
) {
  const messageId = randomUUID();
  const now = new Date().toISOString();
  await db
    .prepare('INSERT INTO messages (id, chat_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(messageId, chatId, role, content, now);
  await db.prepare('UPDATE chats SET updated_at = ? WHERE id = ?').run(now, chatId);
  return messageId;
}

async function attachFixture(chatId: string, userId: string, relativePath: string) {
  const filePath = path.resolve(repoRoot, relativePath);
  const content = readFileSync(filePath);
  const extension = path.extname(filePath).toLowerCase();
  const mimeType = getMimeType(extension);
  const processed = await processUploadBuffer({
    originalName: path.basename(filePath),
    extension,
    mimeType,
    content,
  });

  const attachment = await createAttachment({
    chatId,
    userId,
    originalName: path.basename(filePath),
    mimeType,
    extension,
    sizeBytes: content.byteLength,
    content,
    extractedText: processed.extractedText,
    processingStatus: processed.processingStatus,
    processingError: processed.processingError,
  });

  return attachment.id;
}

function getMimeType(extension: string) {
  const mimeTypes: Record<string, string> = {
    '.csv': 'text/csv',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.txt': 'text/plain',
    '.json': 'application/json',
  };

  return mimeTypes[extension] ?? 'application/octet-stream';
}

function writeFrontendReplayReport(replayLogs: Awaited<ReturnType<typeof runScenario>>[]) {
  mkdirSync(frontendReplayDir, { recursive: true });
  const report = buildGenerateDashboardReplayReport(replayLogs);
  const reportPath = path.join(frontendReplayDir, 'latest.json');
  writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
  console.log(`Replay UI salvo em: ${reportPath}`);
}

async function writeStaticReplayExports(
  chatId: string,
  userId: string,
  payload: GeneratedDashboardToolResult,
  artifacts: Array<{
    id: string;
    format: 'pdf' | 'xlsx';
    fileName: string;
    endpoint: string;
  }>
) {
  if (artifacts.length === 0) return;

  mkdirSync(frontendReplayExportsDir, { recursive: true });

  for (const artifact of artifacts) {
    const lookup = await getGeneratedDashboardArtifactForExport({
      chatId,
      userId,
      artifactId: artifact.id,
      format: artifact.format,
    });

    if (lookup.status !== 'ready') continue;

    const exported = await buildGeneratedDashboardExport(lookup.artifact);
    const staticFileName = `${artifact.id}-${safeStaticFileName(exported.fileName)}`;
    const staticPath = path.join(frontendReplayExportsDir, staticFileName);
    writeFileSync(staticPath, exported.content);
    const staticEndpoint = `/generate-dashboard-replay/exports/${staticFileName}`;
    artifact.endpoint = staticEndpoint;
    replaceExportEndpoint(payload, artifact.id, staticEndpoint, exported.fileName);
  }
}

function replaceExportEndpoint(
  payload: GeneratedDashboardToolResult,
  artifactId: string,
  endpoint: string,
  fileName: string
) {
  const exports = [
    ...(payload.exports ?? []),
    ...payload.blocks.flatMap((block) => block.exports ?? []),
  ];

  for (const target of exports) {
    if ((target as GeneratedDashboardExportTarget).artifactId !== artifactId) continue;
    target.endpoint = endpoint;
    target.fileName = fileName;
  }
}

function safeStaticFileName(fileName: string) {
  return fileName
    .replace(/[\r\n"]/g, '_')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
    .slice(0, 180);
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
