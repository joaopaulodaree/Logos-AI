export type UserTheme = 'system' | 'light' | 'dark';
export type UserLanguage = 'pt-BR' | 'en-US';

export type UserSettings = {
  theme: UserTheme;
  language: UserLanguage;
  instructions: string;
  updatedAt: string;
};

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'dark',
  language: 'pt-BR',
  instructions: '',
  updatedAt: '',
};
