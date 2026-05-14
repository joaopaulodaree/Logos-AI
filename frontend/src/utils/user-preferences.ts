import { DEFAULT_SETTINGS, type UserSettings, type UserTheme } from '../types/settings';

const SETTINGS_CACHE_KEY = 'auth_settings';

function getSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'dark';
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function applyTheme(theme: UserTheme) {
  if (typeof document === 'undefined') return;

  const resolvedTheme = theme === 'system' ? getSystemTheme() : theme;
  document.documentElement.dataset.theme = resolvedTheme;
  document.documentElement.style.colorScheme = resolvedTheme;
}

export function loadCachedSettings(): UserSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;

  const raw = window.localStorage.getItem(SETTINGS_CACHE_KEY);
  if (!raw) return DEFAULT_SETTINGS;

  try {
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      aiProvider: parsed.aiProvider ?? DEFAULT_SETTINGS.aiProvider,
      instructions: parsed.instructions ?? '',
      updatedAt: parsed.updatedAt ?? '',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function cacheSettings(settings: UserSettings) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings));
}

export function clearCachedSettings() {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(SETTINGS_CACHE_KEY);
}
