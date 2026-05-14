import { db } from '../database/db.js';
import { getAvailableAiProviders, readAiProvider, type AiProvider } from './ai-provider.config.js';

export const ALLOWED_THEMES = ['system', 'light', 'dark'] as const;
export const ALLOWED_LANGUAGES = ['pt-BR', 'en-US'] as const;
export const DEFAULT_THEME = 'dark';
export const DEFAULT_LANGUAGE = 'pt-BR';
export const MAX_INSTRUCTIONS_LENGTH = 4000;
export const DEFAULT_AI_PROVIDER: AiProvider = readAiProvider(process.env.AI_PROVIDER);

export type UserTheme = (typeof ALLOWED_THEMES)[number];
export type UserLanguage = (typeof ALLOWED_LANGUAGES)[number];

export type UserSettings = {
  theme: UserTheme;
  language: UserLanguage;
  aiProvider: AiProvider;
  instructions: string;
  updatedAt: string;
};

type UserSettingsRow = {
  theme: string | null;
  language: string | null;
  ai_provider: string | null;
  instructions: string | null;
  updated_at: string | Date;
};

function normalizeTheme(theme?: string | null): UserTheme {
  return ALLOWED_THEMES.includes(theme as UserTheme) ? (theme as UserTheme) : DEFAULT_THEME;
}

function normalizeLanguage(language?: string | null): UserLanguage {
  return ALLOWED_LANGUAGES.includes(language as UserLanguage)
    ? (language as UserLanguage)
    : DEFAULT_LANGUAGE;
}

function normalizeInstructions(instructions?: string | null) {
  return instructions?.trim() ?? '';
}

function normalizeUpdatedAt(updatedAt: string | Date) {
  return updatedAt instanceof Date ? updatedAt.toISOString() : updatedAt;
}

function mapSettingsRow(row: UserSettingsRow): UserSettings {
  return {
    theme: normalizeTheme(row.theme),
    language: normalizeLanguage(row.language),
    aiProvider: normalizeAiProvider(row.ai_provider),
    instructions: normalizeInstructions(row.instructions),
    updatedAt: normalizeUpdatedAt(row.updated_at),
  };
}

export async function ensureUserSettings(userId: string) {
  const existing = await db
    .prepare(
      `SELECT theme, language, instructions, updated_at
       , ai_provider
       FROM user_settings
       WHERE user_id = ?`
    )
    .get<UserSettingsRow>(userId);

  if (existing) {
    return mapSettingsRow(existing);
  }

  const now = new Date().toISOString();
  const inserted = await db
    .prepare(
      `INSERT INTO user_settings (user_id, theme, language, ai_provider, instructions, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       RETURNING theme, language, ai_provider, instructions, updated_at`
    )
    .get<UserSettingsRow>(userId, DEFAULT_THEME, DEFAULT_LANGUAGE, DEFAULT_AI_PROVIDER, '', now);

  if (!inserted) {
    throw new Error('Nao foi possivel inicializar configuracoes do usuario.');
  }

  return mapSettingsRow(inserted);
}

export async function getUserSettings(userId: string) {
  return ensureUserSettings(userId);
}

export async function updateUserSettings(
  userId: string,
  updates: Partial<Pick<UserSettings, 'theme' | 'language' | 'aiProvider' | 'instructions'>>
) {
  const current = await ensureUserSettings(userId);
  const nextTheme = normalizeTheme(updates.theme ?? current.theme);
  const nextLanguage = normalizeLanguage(updates.language ?? current.language);
  const requestedProvider = updates.aiProvider ?? current.aiProvider;
  const nextAiProvider = getAvailableAiProviders().includes(requestedProvider)
    ? requestedProvider
    : DEFAULT_AI_PROVIDER;
  const nextInstructions = normalizeInstructions(updates.instructions ?? current.instructions);
  const now = new Date().toISOString();

  const updated = await db
    .prepare(
      `UPDATE user_settings
       SET theme = ?,
           language = ?,
           ai_provider = ?,
           instructions = ?,
           updated_at = ?
       WHERE user_id = ?
       RETURNING theme, language, ai_provider, instructions, updated_at`
    )
    .get<UserSettingsRow>(nextTheme, nextLanguage, nextAiProvider, nextInstructions, now, userId);

  if (!updated) {
    throw new Error('Nao foi possivel atualizar configuracoes do usuario.');
  }

  return mapSettingsRow(updated);
}
function normalizeAiProvider(provider?: string | null): AiProvider {
  if (!provider) return DEFAULT_AI_PROVIDER;
  try {
    return readAiProvider(provider);
  } catch {
    return DEFAULT_AI_PROVIDER;
  }
}
