import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from 'react';
import {
  login as apiLogin,
  register as apiRegister,
  logout as apiLogout,
  getMe,
  type User,
  type LoginData,
  type RegisterData,
} from '../services/auth.service';
import { ApiError } from '../services/api';
import { DEFAULT_SETTINGS, type UserSettings } from '../types/settings';
import {
  applyTheme,
  cacheSettings,
  clearCachedSettings,
  loadCachedSettings,
} from '../utils/user-preferences';

interface AuthContextType {
  user: User | null;
  settings: UserSettings;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (data: LoginData) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  setSettings: (settings: UserSettings) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettingsState] = useState<UserSettings>(() => loadCachedSettings());
  const [isLoading, setIsLoading] = useState(true);

  const setSettings = useCallback((nextSettings: UserSettings) => {
    setSettingsState(nextSettings);
    cacheSettings(nextSettings);
  }, []);

  // On mount, check if there is a stored token and validate it
  useEffect(() => {
    const token = localStorage.getItem('auth_token');
    if (!token) {
      setIsLoading(false);
      return;
    }

    getMe()
      .then(({ user, settings }) => {
        setUser(user);
        setSettings(settings);
      })
      .catch((error: unknown) => {
        // Só encerra a sessão quando o servidor recusa o token; uma falha
        // temporária de rede ou do backend não deve desconectar o usuário.
        if (!(error instanceof ApiError) || (error.status !== 401 && error.status !== 404)) return;
        localStorage.removeItem('auth_token');
        localStorage.removeItem('auth_user');
        clearCachedSettings();
        setSettingsState(DEFAULT_SETTINGS);
      })
      .finally(() => setIsLoading(false));
  }, [setSettings]);

  useEffect(() => {
    applyTheme(settings.theme);

    if (typeof window === 'undefined' || settings.theme !== 'system') {
      return;
    }

    const media = window.matchMedia('(prefers-color-scheme: light)');
    const handleChange = () => applyTheme('system');
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, [settings.theme]);

  const login = useCallback(async (data: LoginData) => {
    const res = await apiLogin(data);
    localStorage.setItem('auth_token', res.token);
    localStorage.setItem('auth_user', JSON.stringify(res.user));
    setUser(res.user);
    setSettings(res.settings);
  }, [setSettings]);

  const register = useCallback(async (data: RegisterData) => {
    const res = await apiRegister(data);
    localStorage.setItem('auth_token', res.token);
    localStorage.setItem('auth_user', JSON.stringify(res.user));
    setUser(res.user);
    setSettings(res.settings);
  }, [setSettings]);

  const logout = useCallback(() => {
    apiLogout();
    setUser(null);
    clearCachedSettings();
    setSettingsState(DEFAULT_SETTINGS);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        settings,
        isLoading,
        isAuthenticated: !!user,
        login,
        register,
        setSettings,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
