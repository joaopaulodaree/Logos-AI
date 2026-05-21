import { db } from '../database/db.js';

type ChatContextMessage = {
  id?: string;
  role: string;
  content: string;
};

type PromptTemplateCommand = {
  name: string;
  title: string;
  content: string;
};

const COMMAND_PATTERN = /(^|\s)\/([a-z0-9]+(?:-[a-z0-9]+)*)\b/g;

export async function listPromptTemplateCommands(userId: string): Promise<PromptTemplateCommand[]> {
  return db
    .prepare('SELECT name, title, content FROM prompt_templates WHERE user_id = ? ORDER BY created_at ASC')
    .all<PromptTemplateCommand>(userId);
}

export function buildPromptTemplateCommandContext(
  messages: ChatContextMessage[],
  templates: PromptTemplateCommand[]
) {
  const templatesByName = new Map(templates.map((template) => [template.name, template]));
  const referencedNames = new Set<string>();

  for (const message of messages) {
    if (message.role !== 'user') continue;
    for (const match of message.content.matchAll(COMMAND_PATTERN)) {
      const name = match[2];
      if (templatesByName.has(name)) {
        referencedNames.add(name);
      }
    }
  }

  if (referencedNames.size === 0) return null;

  const commandDocs = Array.from(referencedNames)
    .map((name) => templatesByName.get(name))
    .filter((template): template is PromptTemplateCommand => Boolean(template))
    .map((template) => [
      `Comando: /${template.name}`,
      `Nome: ${template.title}`,
      `Significado: ${template.content}`,
    ].join('\n'))
    .join('\n\n');

  return [
    'O usuário pode enviar comandos de templates de prompt no formato /atalho.',
    'Quando a mensagem do usuário contiver um dos comandos abaixo, interprete o comando como o prompt correspondente.',
    'Mantenha a intenção do restante da mensagem do usuário e não peça para o usuário reescrever o comando.',
    '',
    commandDocs,
  ].join('\n');
}

export function prependPromptTemplateCommandContext(
  messages: ChatContextMessage[],
  templates: PromptTemplateCommand[]
): ChatContextMessage[] {
  const context = buildPromptTemplateCommandContext(messages, templates);
  if (!context) return messages;
  return [{ role: 'system', content: context }, ...messages];
}
