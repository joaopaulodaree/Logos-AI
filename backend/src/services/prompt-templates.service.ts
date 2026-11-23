import { randomUUID } from 'crypto';
import { db } from '../database/db.js';

const VARIABLE_PATTERN = /\{(\w+)\}/g;
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const DEFAULT_TEMPLATES = [
  {
    name: 'analisar-csv',
    title: 'Analisar CSV',
    content: 'Analise o arquivo CSV {arquivo} e me mostre: resumo estatístico das colunas {colunas}.',
  },
  {
    name: 'resumir-pdf',
    title: 'Resumir PDF',
    content: 'Resuma o documento {documento} em {n_pontos} pontos principais.',
  },
  {
    name: 'traduzir',
    title: 'Traduzir texto',
    content: 'Traduza o seguinte texto para {idioma}:\n\n{texto}',
  },
  {
    name: 'explicar-codigo',
    title: 'Explicar código',
    content: 'Explique o seguinte código {linguagem} para um desenvolvedor {nivel}:\n\n{codigo}',
  },
];

export async function seedDefaultTemplates(userId: string): Promise<void> {
  const now = new Date().toISOString();
  for (const tpl of DEFAULT_TEMPLATES) {
    const variables = extractVariables(tpl.content);
    await db
      .prepare(
        'INSERT INTO prompt_templates (id, user_id, name, title, content, variables, is_default, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (user_id, name) DO NOTHING'
      )
      .run(
        randomUUID(),
        userId,
        tpl.name,
        tpl.title,
        tpl.content,
        JSON.stringify(variables),
        true,
        now,
        now,
      );
  }
}

type ValidationResult = { ok: true } | { ok: false; error: string };

export function validateTemplatePayload(payload: Record<string, unknown>): ValidationResult {
  const { name, title, content } = payload;

  if (!name || typeof name !== 'string' || name.trim() === '') {
    return { ok: false, error: 'name é obrigatório.' };
  }
  if (!SLUG_PATTERN.test(name as string)) {
    return { ok: false, error: 'name deve conter apenas letras minúsculas, números e hífens.' };
  }
  if (!title || typeof title !== 'string' || (title as string).trim() === '') {
    return { ok: false, error: 'title é obrigatório.' };
  }
  if (!content || typeof content !== 'string' || (content as string).trim() === '') {
    return { ok: false, error: 'content é obrigatório.' };
  }

  return { ok: true };
}

export function extractVariables(content: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const match of content.matchAll(VARIABLE_PATTERN)) {
    const name = match[1];
    if (!seen.has(name)) {
      seen.add(name);
      result.push(name);
    }
  }

  return result;
}
