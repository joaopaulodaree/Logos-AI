export type UserTheme = 'system' | 'light' | 'dark';
export type UserLanguage = 'pt-BR' | 'en-US';
export type AiProvider = 'groq' | 'openrouter' | 'ollama';

export type UserSettings = {
  theme: UserTheme;
  language: UserLanguage;
  aiProvider: AiProvider;
  instructions: string;
  updatedAt: string;
};

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'dark',
  language: 'pt-BR',
  aiProvider: 'groq',
  instructions: '',
  updatedAt: '',
};
