import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  ChevronDown,
  Globe,
  KeyRound,
  Link2,
  Monitor,
  Moon,
  Palette,
  PlugZap,
  Plus,
  RefreshCcw,
  Save,
  ScrollText,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { MainLayout } from '../components/layout/MainLayout';
import { useAuth } from '../contexts/AuthContext';
import { t } from '../i18n';
import { changePassword, deleteAccount } from '../services/account.service';
import {
  getMetabaseConnector,
  getTavilyConnector,
  removeMetabaseConnector,
  removeTavilyConnector,
  saveMetabaseConnector,
  saveTavilyConnector,
  type MetabaseConnector,
  type TavilyConnector,
} from '../services/connectors.service';
import { getAiConfigs, patchSettings, putAiConfig, type UserAiConfig } from '../services/settings.service';
import type { AiProvider, UserLanguage, UserTheme } from '../types/settings';
import type { PromptTemplate } from '../hooks/usePromptTemplates';
import { usePromptTemplates } from '../hooks/usePromptTemplates';
import './SettingsPage.css';

type TabKey = 'general' | 'instructions' | 'account' | 'connectors' | 'ai' | 'templates';

const themeOptions: Array<{ value: UserTheme; labelKey: 'settings.themeSystem' | 'settings.themeLight' | 'settings.themeDark'; icon: typeof Monitor }> = [
  { value: 'system', labelKey: 'settings.themeSystem', icon: Monitor },
  { value: 'light', labelKey: 'settings.themeLight', icon: Sun },
  { value: 'dark', labelKey: 'settings.themeDark', icon: Moon },
];

const languageOptions: Array<{ value: UserLanguage; labelKey: 'settings.languagePtBr' | 'settings.languageEnUs'; badge: string }> = [
  { value: 'pt-BR', labelKey: 'settings.languagePtBr', badge: 'PT' },
  { value: 'en-US', labelKey: 'settings.languageEnUs', badge: 'EN' },
];

function isConnected(connector?: MetabaseConnector | null) {
  return Boolean(connector?.config?.siteUrl && connector?.config?.apiKey && connector?.config?.secretKey);
}

const AI_PROVIDERS: Array<{ value: AiProvider; label: string }> = [
  { value: 'ollama', label: 'Ollama' },
  { value: 'groq', label: 'Groq' },
  { value: 'openrouter', label: 'OpenRouter' },
];

const TEMPLATE_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const TEMPLATE_VARIABLE_PATTERN = /\{(\w+)\}/g;

function titleFromShortcut(shortcut: string) {
  return shortcut
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function extractTemplateVariables(content: string) {
  const variables = new Set<string>();
  for (const match of content.matchAll(TEMPLATE_VARIABLE_PATTERN)) {
    variables.add(match[1]);
  }
  return Array.from(variables);
}

function promptPreview(content: string) {
  return content.length > 60 ? `${content.slice(0, 57)}...` : content;
}

function normalizeTab(tab: string | null): TabKey {
  return tab === 'general' || tab === 'instructions' || tab === 'account' || tab === 'connectors' || tab === 'ai' || tab === 'templates'
    ? tab
    : 'general';
}

interface SettingsPageProps {
  templates?: PromptTemplate[];
  onTemplateCreate?: (payload: { name: string; title: string; content: string }) => void;
  onTemplateUpdate?: (id: string, payload: Partial<{ name: string; title: string; content: string }>) => void;
  onTemplateDelete?: (id: string) => void;
}

export function SettingsPage({ templates: templatesProp, onTemplateCreate: onCreateProp, onTemplateUpdate: _onTemplateUpdate, onTemplateDelete: onDeleteProp }: SettingsPageProps = {}) {
  const promptTemplates = usePromptTemplates();
  const templates = templatesProp ?? promptTemplates.templates;
  const onTemplateCreate = onCreateProp ?? promptTemplates.createTemplate;
  const onTemplateDelete = onDeleteProp ?? promptTemplates.deleteTemplate;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, settings, setSettings, logout } = useAuth();
  const language = settings.language;

  const [tab, setTab] = useState<TabKey>(() => normalizeTab(searchParams.get('tab')));
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateTitle, setNewTemplateTitle] = useState('');
  const [newTemplateContent, setNewTemplateContent] = useState('');
  const [isCreateTemplateOpen, setIsCreateTemplateOpen] = useState(false);
  const [newTemplateTitleTouched, setNewTemplateTitleTouched] = useState(false);
  const [templateStatusMsg, setTemplateStatusMsg] = useState('');
  const [templateErrorMsg, setTemplateErrorMsg] = useState('');
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');

  const onTemplateUpdate = _onTemplateUpdate ?? promptTemplates.updateTemplate;
  const newTemplateVariables = useMemo(() => extractTemplateVariables(newTemplateContent), [newTemplateContent]);
  const isNewTemplateNameValid = newTemplateName === '' || TEMPLATE_SLUG_PATTERN.test(newTemplateName);

  function startEdit(tpl: PromptTemplate) {
    setEditingId(tpl.id);
    setEditTitle(tpl.title);
    setEditContent(tpl.content);
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function saveEdit(id: string) {
    setTemplateStatusMsg('');
    setTemplateErrorMsg('');
    setIsSavingTemplate(true);
    try {
      await onTemplateUpdate(id, { title: editTitle, content: editContent });
      setEditingId(null);
      setTemplateStatusMsg('Template salvo.');
    } catch (error) {
      setTemplateErrorMsg(error instanceof Error ? error.message : 'Falha ao salvar template.');
    } finally {
      setIsSavingTemplate(false);
    }
  }

  function handleNewTemplateNameChange(value: string) {
    setNewTemplateName(value);
    if (!newTemplateTitleTouched) {
      setNewTemplateTitle(titleFromShortcut(value));
    }
  }

  function handleNewTemplateTitleChange(value: string) {
    setNewTemplateTitle(value);
    setNewTemplateTitleTouched(true);
  }

  async function handleCreateTemplate(event: FormEvent) {
    event.preventDefault();
    if (!TEMPLATE_SLUG_PATTERN.test(newTemplateName)) return;

    setTemplateStatusMsg('');
    setTemplateErrorMsg('');
    setIsSavingTemplate(true);
    try {
      await onTemplateCreate?.({
        name: newTemplateName,
        title: newTemplateTitle.trim() || titleFromShortcut(newTemplateName),
        content: newTemplateContent,
      });
      setNewTemplateName('');
      setNewTemplateTitle('');
      setNewTemplateContent('');
      setNewTemplateTitleTouched(false);
      setIsCreateTemplateOpen(false);
      setTemplateStatusMsg('Template criado.');
    } catch (error) {
      setTemplateErrorMsg(error instanceof Error ? error.message : 'Falha ao criar template.');
    } finally {
      setIsSavingTemplate(false);
    }
  }

  async function handleDeleteTemplate(template: PromptTemplate) {
    if (template.is_default && !window.confirm('Este é um template padrão. Tem certeza?')) {
      return;
    }
    setTemplateStatusMsg('');
    setTemplateErrorMsg('');
    setIsSavingTemplate(true);
    try {
      await onTemplateDelete?.(template.id);
      setTemplateStatusMsg('Template excluído.');
    } catch (error) {
      setTemplateErrorMsg(error instanceof Error ? error.message : 'Falha ao excluir template.');
    } finally {
      setIsSavingTemplate(false);
    }
  }
  const [metabase, setMetabase] = useState<MetabaseConnector | null>(null);
  const [siteUrl, setSiteUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [themeValue, setThemeValue] = useState<UserTheme>(settings.theme);
  const [languageValue, setLanguageValue] = useState<UserLanguage>(settings.language);
  const [instructionsValue, setInstructionsValue] = useState(settings.instructions);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [deletePasswordValue, setDeletePasswordValue] = useState('');
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [connectorStatusMsg, setConnectorStatusMsg] = useState('');
  const [connectorErrorMsg, setConnectorErrorMsg] = useState('');
  const [tavily, setTavily] = useState<TavilyConnector | null>(null);
  const [tavilyApiKey, setTavilyApiKey] = useState('');
  const [tavilyStatusMsg, setTavilyStatusMsg] = useState('');
  const [tavilyErrorMsg, setTavilyErrorMsg] = useState('');
  const [isSavingTavily, setIsSavingTavily] = useState(false);
  const [generalStatusMsg, setGeneralStatusMsg] = useState('');
  const [generalErrorMsg, setGeneralErrorMsg] = useState('');
  const [instructionsStatusMsg, setInstructionsStatusMsg] = useState('');
  const [instructionsErrorMsg, setInstructionsErrorMsg] = useState('');
  const [accountStatusMsg, setAccountStatusMsg] = useState('');
  const [accountErrorMsg, setAccountErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingConnector, setIsSavingConnector] = useState(false);
  const [isSavingPreferences, setIsSavingPreferences] = useState(false);
  const [isSavingInstructions, setIsSavingInstructions] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const [aiConfigs, setAiConfigs] = useState<Record<AiProvider, UserAiConfig | null>>({ ollama: null, groq: null, openrouter: null });
  const [selectedAiProvider, setSelectedAiProvider] = useState<AiProvider>(settings.aiProvider);
  const [aiApiKey, setAiApiKey] = useState('');
  const [aiModel, setAiModel] = useState('');
  const [aiBaseUrl, setAiBaseUrl] = useState('');
  const [isSavingAiConfig, setIsSavingAiConfig] = useState(false);
  const [aiConfigStatusMsg, setAiConfigStatusMsg] = useState('');
  const [aiConfigErrorMsg, setAiConfigErrorMsg] = useState('');
  const [expandedConnectors, setExpandedConnectors] = useState<Set<string>>(new Set());

  function toggleConnector(id: string) {
    setExpandedConnectors(prev => {
      const next = new Set(prev);
      if (next.has(id)) { next.delete(id); } else { next.add(id); }
      return next;
    });
  }

  useEffect(() => {
    setTab(normalizeTab(searchParams.get('tab')));
  }, [searchParams]);

  useEffect(() => {
    setThemeValue(settings.theme);
    setLanguageValue(settings.language);
    setInstructionsValue(settings.instructions);
  }, [settings]);

  useEffect(() => {
    let active = true;
    getAiConfigs()
      .then((res) => {
        if (!active) return;
        const map: Record<AiProvider, UserAiConfig | null> = { ollama: null, groq: null, openrouter: null };
        for (const c of res.configs) map[c.provider] = c;
        setAiConfigs(map);
        const provider = settings.aiProvider;
        setSelectedAiProvider(provider);
        setAiApiKey(map[provider]?.apiKey ?? '');
        setAiModel(map[provider]?.model ?? '');
        setAiBaseUrl(map[provider]?.baseUrl ?? '');
      })
      .catch(() => setAiConfigErrorMsg(t(language, 'settings.loadAiConfigFailed')));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadConnector() {
      setIsLoading(true);
      setConnectorErrorMsg('');

      try {
        const res = await getMetabaseConnector();
        if (!active) return;

        setMetabase(res.connector);
        setSiteUrl(res.connector?.config.siteUrl ?? '');
        setApiKey(res.connector?.config.apiKey ?? '');
        setSecretKey(res.connector?.config.secretKey ?? '');
      } catch (error) {
        if (active) {
          setConnectorErrorMsg(error instanceof Error ? error.message : t(language, 'settings.loadConnectorFailed'));
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    loadConnector();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    getTavilyConnector()
      .then((res) => {
        if (!active) return;
        setTavily(res.connector);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const metabaseReady = useMemo(() => isConnected(metabase), [metabase]);
  const tavilyReady = tavily?.status === 'connected';

  function switchTab(nextTab: TabKey) {
    setTab(nextTab);
    setSearchParams({ tab: nextTab });
  }

  async function handleSaveConnector(event: FormEvent) {
    event.preventDefault();
    setConnectorErrorMsg('');
    setConnectorStatusMsg('');
    setIsSavingConnector(true);

    try {
      const resolvedSiteUrl = siteUrl.trim() || 'http://localhost:3000';
      const res = await saveMetabaseConnector({
        siteUrl: resolvedSiteUrl,
        apiKey: apiKey.trim() || undefined,
        secretKey: secretKey.trim() || undefined,
      });

      setSiteUrl(resolvedSiteUrl);
      setSecretKey(res.connector.config.secretKey ?? secretKey.trim());
      setMetabase(res.connector);
      setConnectorStatusMsg(t(language, 'settings.metabaseSaved'));
    } catch (error) {
      setConnectorErrorMsg(error instanceof Error ? error.message : t(language, 'settings.saveConnectorFailed'));
    } finally {
      setIsSavingConnector(false);
    }
  }

  async function handleRemoveConnector() {
    setConnectorErrorMsg('');
    setConnectorStatusMsg('');

    try {
      await removeMetabaseConnector();
      setMetabase(null);
      setSiteUrl('');
      setApiKey('');
      setSecretKey('');
      setConnectorStatusMsg(t(language, 'settings.metabaseRemoved'));
    } catch (error) {
      setConnectorErrorMsg(error instanceof Error ? error.message : t(language, 'settings.removeConnectorFailed'));
    }
  }

  async function handleSaveTavily(event: FormEvent) {
    event.preventDefault();
    setTavilyErrorMsg('');
    setTavilyStatusMsg('');

    if (!tavilyApiKey.trim()) {
      setTavilyErrorMsg('Informe a API Key do Tavily.');
      return;
    }

    try {
      setIsSavingTavily(true);
      const res = await saveTavilyConnector({ apiKey: tavilyApiKey.trim() });
      setTavily(res.connector);
      setTavilyApiKey('');
      setTavilyStatusMsg('Tavily conectado com sucesso.');
    } catch (error) {
      setTavilyErrorMsg(error instanceof Error ? error.message : 'Erro ao salvar conector Tavily.');
    } finally {
      setIsSavingTavily(false);
    }
  }

  async function handleRemoveTavily() {
    setTavilyErrorMsg('');
    setTavilyStatusMsg('');
    try {
      await removeTavilyConnector();
      setTavily(null);
      setTavilyStatusMsg('Tavily removido.');
    } catch (error) {
      setTavilyErrorMsg(error instanceof Error ? error.message : 'Erro ao remover conector Tavily.');
    }
  }

  async function handleSavePreferences(event: FormEvent) {
    event.preventDefault();
    setGeneralErrorMsg('');
    setGeneralStatusMsg('');
    setIsSavingPreferences(true);

    try {
      const res = await patchSettings({
        theme: themeValue,
        language: languageValue,
      });
      setSettings(res.settings);
      setGeneralStatusMsg(t(res.settings.language, 'settings.preferencesSaved'));
    } catch (error) {
      setGeneralErrorMsg(error instanceof Error ? error.message : t(language, 'settings.savePreferencesFailed'));
    } finally {
      setIsSavingPreferences(false);
    }
  }

  async function handleSaveInstructions(event: FormEvent) {
    event.preventDefault();
    setInstructionsErrorMsg('');
    setInstructionsStatusMsg('');
    setIsSavingInstructions(true);

    try {
      const res = await patchSettings({ instructions: instructionsValue });
      setSettings(res.settings);
      setInstructionsStatusMsg(t(res.settings.language, 'settings.instructionsSaved'));
    } catch (error) {
      setInstructionsErrorMsg(error instanceof Error ? error.message : t(language, 'settings.saveInstructionsFailed'));
    } finally {
      setIsSavingInstructions(false);
    }
  }

  async function handleChangePassword(event: FormEvent) {
    event.preventDefault();
    setAccountErrorMsg('');
    setAccountStatusMsg('');

    if (newPassword !== confirmPassword) {
      setAccountErrorMsg(t(language, 'login.passwordMismatch'));
      return;
    }

    setIsSavingPassword(true);

    try {
      await changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setAccountStatusMsg(t(language, 'settings.passwordChanged'));
    } catch (error) {
      setAccountErrorMsg(error instanceof Error ? error.message : t(language, 'settings.changePasswordFailed'));
    } finally {
      setIsSavingPassword(false);
    }
  }

  function handleAiProviderChange(provider: AiProvider) {
    setSelectedAiProvider(provider);
    setAiApiKey(aiConfigs[provider]?.apiKey ?? '');
    setAiModel(aiConfigs[provider]?.model ?? '');
    setAiBaseUrl(aiConfigs[provider]?.baseUrl ?? '');
    setAiConfigStatusMsg('');
    setAiConfigErrorMsg('');
  }

  async function handleSaveAiConfig(event: FormEvent) {
    event.preventDefault();
    setAiConfigErrorMsg('');
    setAiConfigStatusMsg('');
    setIsSavingAiConfig(true);

    try {
      const [configRes, settingsRes] = await Promise.all([
        putAiConfig(selectedAiProvider, {
          apiKey: aiApiKey.trim() || undefined,
          model: aiModel.trim() || undefined,
          baseUrl: aiBaseUrl.trim() || undefined,
        }),
        patchSettings({ aiProvider: selectedAiProvider }),
      ]);
      setAiConfigs((prev) => ({ ...prev, [selectedAiProvider]: configRes.config }));
      setSettings(settingsRes.settings);
      setAiConfigStatusMsg(t(language, 'settings.aiConfigSaved'));
    } catch (error) {
      setAiConfigErrorMsg(error instanceof Error ? error.message : t(language, 'settings.saveAiConfigFailed'));
    } finally {
      setIsSavingAiConfig(false);
    }
  }

  async function handleDeleteAccount(event: FormEvent) {
    event.preventDefault();
    setAccountErrorMsg('');
    setIsDeletingAccount(true);

    try {
      await deleteAccount({
        password: deletePasswordValue,
        confirmation: deleteConfirmation as 'DELETE',
      });
      logout();
      navigate('/login', { replace: true });
    } catch (error) {
      setAccountErrorMsg(error instanceof Error ? error.message : t(language, 'settings.deleteAccountFailed'));
    } finally {
      setIsDeletingAccount(false);
    }
  }

  return (
    <MainLayout>
      <div className="settings-page">
        <header className="settings-hero">
          <button className="settings-back" onClick={() => navigate('/chat')}>
            <ArrowLeft size={16} />
            {t(language, 'settings.backToChat')}
          </button>
          <div className="settings-hero-copy">
            <span className="settings-eyebrow">{t(language, 'settings.title')}</span>
            <h1>{t(language, 'settings.title')}</h1>
            <p>{t(language, 'settings.subtitle')}</p>
          </div>
        </header>

        <div className="settings-shell">
          <aside className="settings-nav">
            <button
              className={`settings-nav-item ${tab === 'general' ? 'active' : ''}`}
              onClick={() => switchTab('general')}
            >
              <Palette size={16} />
              {t(language, 'settings.general')}
            </button>
            <button
              className={`settings-nav-item ${tab === 'instructions' ? 'active' : ''}`}
              onClick={() => switchTab('instructions')}
            >
              <ScrollText size={16} />
              {t(language, 'settings.instructions')}
            </button>
            <button
              className={`settings-nav-item ${tab === 'account' ? 'active' : ''}`}
              onClick={() => switchTab('account')}
            >
              <ShieldCheck size={16} />
              {t(language, 'settings.account')}
            </button>
            <button
              className={`settings-nav-item ${tab === 'connectors' ? 'active' : ''}`}
              onClick={() => switchTab('connectors')}
            >
              <PlugZap size={16} />
              {t(language, 'settings.connectors')}
            </button>
            <button
              className={`settings-nav-item ${tab === 'ai' ? 'active' : ''}`}
              onClick={() => switchTab('ai')}
            >
              <Bot size={16} />
              {t(language, 'settings.aiModels')}
            </button>
            <button
              className={`settings-nav-item ${tab === 'templates' ? 'active' : ''}`}
              onClick={() => switchTab('templates')}
            >
              <ScrollText size={16} />
              Templates
            </button>
          </aside>

          <section className="settings-panel">
            {isLoading ? (
              <div className="settings-card">
                <div className="settings-card-header">
                  <div>
                    <h2>{t(language, 'settings.loading')}</h2>
                    <p>{t(language, 'settings.loadingConnector')}</p>
                  </div>
                </div>
              </div>
            ) : tab === 'general' ? (
              <div className="settings-stack">
                <div className="settings-card">
                  <div className="settings-card-header">
                    <div>
                      <h2>{t(language, 'settings.profile')}</h2>
                      <p>{t(language, 'settings.activeAccountInfo')}</p>
                    </div>
                  </div>

                  <div className="settings-grid">
                    <div className="settings-info-row">
                      <span>{t(language, 'settings.user')}</span>
                      <strong>{user?.name}</strong>
                    </div>
                    <div className="settings-info-row">
                      <span>{t(language, 'settings.email')}</span>
                      <strong>{user?.email}</strong>
                    </div>
                  </div>
                </div>

                <div className="settings-card">
                  <div className="settings-card-header">
                    <div>
                      <h2>{t(language, 'settings.appearance')}</h2>
                      <p>{t(language, 'settings.appearanceDesc')}</p>
                    </div>
                  </div>

                  <form className="settings-form" onSubmit={handleSavePreferences}>
                    <label className="settings-field">
                      <span>{t(language, 'settings.theme')}</span>
                      <div className="settings-choice-grid" role="radiogroup" aria-label={t(language, 'settings.theme')}>
                        {themeOptions.map((option) => {
                          const Icon = option.icon;
                          const active = themeValue === option.value;

                          return (
                            <button
                              key={option.value}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              className={`settings-choice-card ${active ? 'active' : ''}`}
                              onClick={() => setThemeValue(option.value)}
                            >
                              <span className="settings-choice-icon">
                                <Icon size={16} />
                              </span>
                              <span className="settings-choice-copy">
                                <strong>{t(language, option.labelKey)}</strong>
                              </span>
                              {active ? (
                                <span className="settings-choice-check">
                                  <Check size={14} />
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    </label>

                    <label className="settings-field">
                      <span>{t(language, 'settings.language')}</span>
                      <div className="settings-choice-grid compact" role="radiogroup" aria-label={t(language, 'settings.language')}>
                        {languageOptions.map((option) => {
                          const active = languageValue === option.value;

                          return (
                            <button
                              key={option.value}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              className={`settings-choice-card ${active ? 'active' : ''}`}
                              onClick={() => setLanguageValue(option.value)}
                            >
                              <span className="settings-choice-icon">
                                <Globe size={16} />
                              </span>
                              <span className="settings-choice-copy">
                                <strong>{t(language, option.labelKey)}</strong>
                              </span>
                              <span className="settings-choice-badge">{option.badge}</span>
                              {active ? (
                                <span className="settings-choice-check">
                                  <Check size={14} />
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    </label>

                    <div className="connector-actions">
                      <button type="submit" className="connector-save-btn" disabled={isSavingPreferences}>
                        <Save size={16} />
                        {isSavingPreferences ? t(language, 'settings.saving') : t(language, 'settings.savePreferences')}
                      </button>
                    </div>
                  </form>

                  {generalStatusMsg ? <p className="settings-feedback success">{generalStatusMsg}</p> : null}
                  {generalErrorMsg ? <p className="settings-feedback error">{generalErrorMsg}</p> : null}
                </div>
              </div>
            ) : tab === 'instructions' ? (
              <div className="settings-card">
                <div className="settings-card-header">
                  <div>
                    <h2>{t(language, 'settings.instructionsTitle')}</h2>
                    <p>{t(language, 'settings.instructionsDesc')}</p>
                  </div>
                </div>

                <form className="settings-form" onSubmit={handleSaveInstructions}>
                  <label className="settings-field">
                    <span>{t(language, 'settings.instructionsLabel')}</span>
                    <textarea
                      className="settings-textarea"
                      rows={10}
                      maxLength={4000}
                      value={instructionsValue}
                      onChange={(event) => setInstructionsValue(event.target.value)}
                      placeholder={t(language, 'settings.instructionsPlaceholder')}
                    />
                  </label>

                  <p className="settings-helper">{t(language, 'settings.instructionsHint')}</p>

                  <div className="connector-actions">
                    <button type="submit" className="connector-save-btn" disabled={isSavingInstructions}>
                      <Save size={16} />
                      {isSavingInstructions ? t(language, 'settings.saving') : t(language, 'settings.saveInstructions')}
                    </button>
                  </div>
                </form>

                {instructionsStatusMsg ? <p className="settings-feedback success">{instructionsStatusMsg}</p> : null}
                {instructionsErrorMsg ? <p className="settings-feedback error">{instructionsErrorMsg}</p> : null}
              </div>
            ) : tab === 'account' ? (
              <div className="settings-stack">
                <div className="settings-card">
                  <div className="settings-card-header">
                    <div>
                      <h2>{t(language, 'settings.accountSecurity')}</h2>
                      <p>{t(language, 'settings.accountSecurityDesc')}</p>
                    </div>
                  </div>

                  <form className="settings-form" onSubmit={handleChangePassword}>
                    <label className="settings-field">
                      <span>{t(language, 'settings.currentPassword')}</span>
                      <div className="connector-input-wrap">
                        <KeyRound size={15} />
                        <input
                          type="password"
                          value={currentPassword}
                          onChange={(event) => setCurrentPassword(event.target.value)}
                        />
                      </div>
                    </label>

                    <label className="settings-field">
                      <span>{t(language, 'settings.newPassword')}</span>
                      <div className="connector-input-wrap">
                        <KeyRound size={15} />
                        <input
                          type="password"
                          value={newPassword}
                          onChange={(event) => setNewPassword(event.target.value)}
                        />
                      </div>
                    </label>

                    <label className="settings-field">
                      <span>{t(language, 'settings.confirmNewPassword')}</span>
                      <div className="connector-input-wrap">
                        <KeyRound size={15} />
                        <input
                          type="password"
                          value={confirmPassword}
                          onChange={(event) => setConfirmPassword(event.target.value)}
                        />
                      </div>
                    </label>

                    <div className="connector-actions">
                      <button type="submit" className="connector-save-btn" disabled={isSavingPassword}>
                        <Save size={16} />
                        {isSavingPassword ? t(language, 'settings.saving') : t(language, 'settings.changePassword')}
                      </button>
                    </div>
                  </form>

                  {accountStatusMsg ? <p className="settings-feedback success">{accountStatusMsg}</p> : null}
                  {accountErrorMsg ? <p className="settings-feedback error">{accountErrorMsg}</p> : null}
                </div>

                <div className="settings-card danger">
                  <div className="settings-card-header">
                    <div>
                      <h2>{t(language, 'settings.dangerZone')}</h2>
                      <p>{t(language, 'settings.dangerZoneDesc')}</p>
                    </div>
                    <div className="settings-status idle">
                      <AlertTriangle size={14} />
                    </div>
                  </div>

                  <form className="settings-form" onSubmit={handleDeleteAccount}>
                    <label className="settings-field">
                      <span>{t(language, 'settings.deletePassword')}</span>
                      <div className="connector-input-wrap">
                        <KeyRound size={15} />
                        <input
                          type="password"
                          value={deletePasswordValue}
                          onChange={(event) => setDeletePasswordValue(event.target.value)}
                        />
                      </div>
                    </label>

                    <label className="settings-field">
                      <span>{t(language, 'settings.deleteConfirmation')}</span>
                      <div className="connector-input-wrap">
                        <AlertTriangle size={15} />
                        <input
                          type="text"
                          value={deleteConfirmation}
                          onChange={(event) => setDeleteConfirmation(event.target.value)}
                          placeholder={t(language, 'settings.deleteConfirmationPlaceholder')}
                        />
                      </div>
                    </label>

                    <p className="settings-helper">{t(language, 'settings.deleteConfirmationHint')}</p>

                    <div className="connector-actions">
                      <button type="submit" className="danger-btn" disabled={isDeletingAccount}>
                        {isDeletingAccount ? t(language, 'settings.deletingAccount') : t(language, 'settings.deleteAccount')}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            ) : tab === 'connectors' ? (
              <div className="settings-stack">
                <div className={`settings-card connector-collapsible ${expandedConnectors.has('metabase') ? 'expanded' : ''}`}>
                  <button
                    type="button"
                    className="settings-card-header connector-toggle"
                    onClick={() => toggleConnector('metabase')}
                    aria-expanded={expandedConnectors.has('metabase')}
                  >
                    <div>
                      <h2>{t(language, 'settings.connectorsTitle')}</h2>
                      <p>{t(language, 'settings.connectorsDesc')}</p>
                    </div>
                    <div className="connector-header-right">
                      <div className={`settings-status ${metabaseReady ? 'ready' : 'idle'}`}>
                        {metabaseReady ? t(language, 'settings.connected') : t(language, 'settings.notConnected')}
                      </div>
                      <span className="connector-chevron">
                        <ChevronDown size={16} />
                      </span>
                    </div>
                  </button>

                  <div className="connector-body">
                    <form className="connector-form" onSubmit={handleSaveConnector}>
                      <label className="connector-field">
                        <span>{t(language, 'settings.siteUrl')}</span>
                        <div className="connector-input-wrap">
                          <Link2 size={15} />
                          <input
                            type="url"
                            placeholder={t(language, 'settings.siteUrlPlaceholder')}
                            value={siteUrl}
                            onChange={(event) => setSiteUrl(event.target.value)}
                          />
                        </div>
                      </label>

                      <label className="connector-field">
                        <span>{t(language, 'settings.apiKey')}</span>
                        <div className="connector-input-wrap">
                          <KeyRound size={15} />
                          <input
                            type="password"
                            placeholder={t(language, 'settings.apiKeyPlaceholder')}
                            value={apiKey}
                            onChange={(event) => setApiKey(event.target.value)}
                          />
                        </div>
                      </label>

                      <label className="connector-field">
                        <span>{t(language, 'settings.embedSecretKey')}</span>
                        <div className="connector-input-wrap">
                          <KeyRound size={15} />
                          <input
                            type="password"
                            placeholder={t(language, 'settings.secretKeyPlaceholder')}
                            value={secretKey}
                            onChange={(event) => setSecretKey(event.target.value)}
                          />
                        </div>
                      </label>

                      <div className="connector-actions">
                        <button type="submit" className="connector-save-btn" disabled={isSavingConnector}>
                          <Save size={16} />
                          {isSavingConnector ? t(language, 'settings.saving') : t(language, 'settings.saveMetabase')}
                        </button>
                        <button type="button" className="connector-secondary-btn" onClick={handleRemoveConnector}>
                          {t(language, 'settings.remove')}
                        </button>
                        <button type="button" className="connector-secondary-btn" onClick={() => window.location.reload()}>
                          <RefreshCcw size={16} />
                          {t(language, 'settings.reload')}
                        </button>
                      </div>
                    </form>

                    {connectorStatusMsg ? <p className="settings-feedback success">{connectorStatusMsg}</p> : null}
                    {connectorErrorMsg ? <p className="settings-feedback error">{connectorErrorMsg}</p> : null}
                  </div>
                </div>

                <div className={`settings-card connector-collapsible ${expandedConnectors.has('tavily') ? 'expanded' : ''}`}>
                  <button
                    type="button"
                    className="settings-card-header connector-toggle"
                    onClick={() => toggleConnector('tavily')}
                    aria-expanded={expandedConnectors.has('tavily')}
                  >
                    <div>
                      <h2>{t(language, 'settings.tavilyTitle')}</h2>
                      <p>{t(language, 'settings.tavilyDesc')}</p>
                    </div>
                    <div className="connector-header-right">
                      <div className={`settings-status ${tavilyReady ? 'ready' : 'idle'}`}>
                        {tavilyReady ? t(language, 'settings.tavilyConnected') : t(language, 'settings.tavilyNotConnected')}
                      </div>
                      <span className="connector-chevron">
                        <ChevronDown size={16} />
                      </span>
                    </div>
                  </button>

                  <div className="connector-body">
                    <form className="connector-form" onSubmit={handleSaveTavily}>
                      <label className="connector-field">
                        <span>{t(language, 'settings.tavilyApiKey')}</span>
                        <div className="connector-input-wrap">
                          <KeyRound size={15} />
                          <input
                            type="password"
                            placeholder={t(language, 'settings.tavilyApiKeyPlaceholder')}
                            value={tavilyApiKey}
                            onChange={(event) => setTavilyApiKey(event.target.value)}
                          />
                        </div>
                      </label>

                      <div className="connector-actions">
                        <button type="submit" className="connector-save-btn" disabled={isSavingTavily}>
                          <Save size={16} />
                          {isSavingTavily ? t(language, 'settings.saving') : t(language, 'settings.saveTavily')}
                        </button>
                        {tavilyReady ? (
                          <button type="button" className="connector-secondary-btn" onClick={() => void handleRemoveTavily()}>
                            {t(language, 'settings.remove')}
                          </button>
                        ) : null}
                      </div>
                    </form>

                    {tavilyStatusMsg ? <p className="settings-feedback success">{tavilyStatusMsg}</p> : null}
                    {tavilyErrorMsg ? <p className="settings-feedback error">{tavilyErrorMsg}</p> : null}
                  </div>
                </div>
              </div>
            ) : tab === 'templates' ? (
              <div className="settings-stack">
                <div className="settings-card">
                  <div className="settings-card-header">
                    <div>
                      <h2>Templates de Prompt</h2>
                      <p>Crie atalhos reutilizáveis com <code>/</code> no chat.</p>
                    </div>
                    <button
                      type="button"
                      className="settings-template-new-btn"
                      aria-label="+ Novo template"
                      onClick={() => setIsCreateTemplateOpen((current) => !current)}
                    >
                      <Plus size={16} />
                      Novo template
                    </button>
                  </div>

                  <div className="settings-template-list" aria-label="Seus templates">
                    <div className="settings-template-list-header">
                      <h3>Seus templates ({templates.length})</h3>
                    </div>

                    {templates.length === 0 ? (
                      <p className="settings-template-empty">Você ainda não tem templates. Crie um abaixo.</p>
                    ) : (
                      templates.map((tpl) =>
                        editingId === tpl.id ? (
                          <div key={tpl.id} className="settings-template-row settings-template-row--editing">
                            <span className="settings-template-slug">/{tpl.name}</span>
                            <label className="settings-template-edit-field">
                              <span>Nome de exibição</span>
                              <input
                                type="text"
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                              />
                            </label>
                            <label className="settings-template-edit-field full">
                              <span>Prompt</span>
                              <textarea
                                value={editContent}
                                onChange={(e) => setEditContent(e.target.value)}
                              />
                            </label>
                            <div className="settings-template-actions">
                              <button type="button" aria-label="Salvar edição" onClick={() => void saveEdit(tpl.id)}>
                                {isSavingTemplate ? 'Salvando...' : 'Salvar'}
                              </button>
                              <button type="button" aria-label="Cancelar edição" onClick={cancelEdit}>
                                Cancelar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div key={tpl.id} className="settings-template-row">
                            <div className="settings-template-main">
                              <div className="settings-template-heading">
                                <span className="settings-template-slug">/{tpl.name}</span>
                                <span className="settings-template-title">{tpl.title}</span>
                                {tpl.is_default ? <span className="settings-template-badge">padrão</span> : null}
                              </div>
                              <p className="settings-template-preview">{promptPreview(tpl.content)}</p>
                            </div>
                            <div className="settings-template-actions">
                              <button
                                type="button"
                                aria-label={`Editar ${tpl.name}`}
                                onClick={() => startEdit(tpl)}
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                aria-label={`Excluir ${tpl.name}`}
                                onClick={() => void handleDeleteTemplate(tpl)}
                              >
                                Excluir
                              </button>
                            </div>
                          </div>
                        )
                      )
                    )}
                  </div>

                  {isCreateTemplateOpen ? (
                    <form className="settings-template-form" onSubmit={(e) => void handleCreateTemplate(e)}>
                      <label className="settings-field">
                        <span>Atalho</span>
                        <input
                          type="text"
                          className={isNewTemplateNameValid ? 'valid' : 'invalid'}
                          placeholder="ex: analisar-csv"
                          value={newTemplateName}
                          onChange={(e) => handleNewTemplateNameChange(e.target.value)}
                        />
                        <p className={`settings-helper ${isNewTemplateNameValid ? 'success' : 'error'}`}>
                          {isNewTemplateNameValid
                            ? 'Palavra após `/` no chat. Apenas letras minúsculas e hifens.'
                            : 'Use apenas letras minúsculas, números e hifens.'}
                        </p>
                      </label>

                      <label className="settings-field">
                        <span>Nome de exibição</span>
                        <input
                          type="text"
                          placeholder="Analisar CSV"
                          value={newTemplateTitle}
                          onChange={(e) => handleNewTemplateTitleChange(e.target.value)}
                        />
                        <p className="settings-helper">Como aparece no menu de sugestões.</p>
                      </label>

                      <label className="settings-field">
                        <span>Prompt</span>
                        <textarea
                          placeholder="Analise o arquivo {arquivo} e destaque os principais padrões."
                          value={newTemplateContent}
                          onChange={(e) => setNewTemplateContent(e.target.value)}
                        />
                        <p className="settings-helper">Texto enviado ao AI. Use {'{variável}'} para marcar partes que você preencherá na hora.</p>
                      </label>

                      {newTemplateVariables.length > 0 ? (
                        <div className="settings-template-variable-list" aria-label="Variáveis detectadas">
                          {newTemplateVariables.map((variable) => (
                            <span key={variable} className="settings-template-variable-chip">{`{${variable}}`}</span>
                          ))}
                        </div>
                      ) : null}

                      <button type="submit" disabled={isSavingTemplate || !TEMPLATE_SLUG_PATTERN.test(newTemplateName) || !newTemplateContent.trim()}>
                        {isSavingTemplate ? 'Criando...' : 'Criar template'}
                      </button>
                    </form>
                  ) : null}

                  {templateStatusMsg ? <p className="settings-feedback success">{templateStatusMsg}</p> : null}
                  {templateErrorMsg ? <p className="settings-feedback error">{templateErrorMsg}</p> : null}
                </div>
              </div>
            ) : (
              <div className="settings-card">
                <div className="settings-card-header">
                  <div>
                    <h2>{t(language, 'settings.aiModelsTitle')}</h2>
                    <p>{t(language, 'settings.aiModelsDesc')}</p>
                  </div>
                </div>

                <form className="settings-form" onSubmit={handleSaveAiConfig}>
                  <label className="settings-field">
                    <span>{t(language, 'settings.aiProvider')}</span>
                    <p className="settings-helper" style={{ marginTop: 0 }}>{t(language, 'settings.aiProviderDesc')}</p>
                    <div className="settings-choice-grid" role="radiogroup" aria-label={t(language, 'settings.aiProvider')}>
                      {AI_PROVIDERS.map((option) => {
                        const active = selectedAiProvider === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            className={`settings-choice-card ${active ? 'active' : ''}`}
                            onClick={() => handleAiProviderChange(option.value)}
                          >
                            <span className="settings-choice-copy">
                              <strong>{option.label}</strong>
                            </span>
                            {active ? (
                              <span className="settings-choice-check">
                                <Check size={14} />
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </label>

                  {selectedAiProvider === 'ollama' ? (
                    <p className="settings-helper">{t(language, 'settings.aiOllamaNote')}</p>
                  ) : (
                    <label className="settings-field">
                      <span>{t(language, 'settings.aiApiKey')}</span>
                      <div className="connector-input-wrap">
                        <KeyRound size={15} />
                        <input
                          type="password"
                          placeholder={t(language, 'settings.aiApiKeyPlaceholder')}
                          value={aiApiKey}
                          onChange={(event) => setAiApiKey(event.target.value)}
                        />
                      </div>
                    </label>
                  )}

                  <label className="settings-field">
                    <span>{t(language, 'settings.aiModel')}</span>
                    <div className="connector-input-wrap">
                      <Bot size={15} />
                      <input
                        type="text"
                        placeholder={t(language, 'settings.aiModelPlaceholder')}
                        value={aiModel}
                        onChange={(event) => setAiModel(event.target.value)}
                      />
                    </div>
                  </label>

                  <label className="settings-field">
                    <span>{t(language, 'settings.aiBaseUrl')}</span>
                    <div className="connector-input-wrap">
                      <Link2 size={15} />
                      <input
                        type="text"
                        placeholder={t(language, 'settings.aiBaseUrlPlaceholder')}
                        value={aiBaseUrl}
                        onChange={(event) => setAiBaseUrl(event.target.value)}
                      />
                    </div>
                  </label>

                  <div className="connector-actions">
                    <button type="submit" className="connector-save-btn" disabled={isSavingAiConfig}>
                      <Save size={16} />
                      {isSavingAiConfig ? t(language, 'settings.saving') : t(language, 'settings.saveAiConfig')}
                    </button>
                  </div>
                </form>

                {aiConfigStatusMsg ? <p className="settings-feedback success">{aiConfigStatusMsg}</p> : null}
                {aiConfigErrorMsg ? <p className="settings-feedback error">{aiConfigErrorMsg}</p> : null}
              </div>
            )}
          </section>
        </div>
      </div>
    </MainLayout>
  );
}
