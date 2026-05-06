import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, KeyRound, Link2, ShieldCheck, PlugZap, RefreshCcw, Save } from 'lucide-react';
import { MainLayout } from '../components/layout/MainLayout';
import { useAuth } from '../contexts/AuthContext';
import {
  getMetabaseConnector,
  removeMetabaseConnector,
  saveMetabaseConnector,
  type MetabaseConnector,
} from '../services/connectors.service';
import './SettingsPage.css';

type TabKey = 'general' | 'connectors';

function isConnected(connector?: MetabaseConnector | null) {
  return Boolean(connector?.config?.siteUrl && connector?.config?.apiKey && connector?.config?.secretKey);
}

export function SettingsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();

  const initialTab = (searchParams.get('tab') as TabKey) || 'connectors';
  const [tab, setTab] = useState<TabKey>(initialTab === 'general' ? 'general' : 'connectors');
  const [metabase, setMetabase] = useState<MetabaseConnector | null>(null);
  const [siteUrl, setSiteUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setTab((searchParams.get('tab') as TabKey) === 'general' ? 'general' : 'connectors');
  }, [searchParams]);

  useEffect(() => {
    let active = true;

    async function loadConnector() {
      setIsLoading(true);
      setErrorMsg('');

      try {
        const res = await getMetabaseConnector();
        if (!active) return;

        setMetabase(res.connector);
        setSiteUrl(res.connector?.config.siteUrl ?? '');
        setApiKey(res.connector?.config.apiKey ?? '');
        setSecretKey(res.connector?.config.secretKey ?? '');
      } catch (err) {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : 'Falha ao carregar conector.');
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

  const metabaseReady = useMemo(() => isConnected(metabase), [metabase]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    setIsSaving(true);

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
      setStatusMsg('Conector Metabase salvo.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao salvar conector.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRemove() {
    setErrorMsg('');
    setStatusMsg('');

    try {
      await removeMetabaseConnector();
      setMetabase(null);
      setSiteUrl('');
      setApiKey('');
      setSecretKey('');
      setStatusMsg('Conector Metabase removido.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao remover conector.');
    }
  }

  return (
    <MainLayout>
      <div className="settings-page">
        <header className="settings-hero">
          <button className="settings-back" onClick={() => navigate('/')}>
            <ArrowLeft size={16} />
            Voltar para chat
          </button>
          <div className="settings-hero-copy">
            <span className="settings-eyebrow">Configurações</span>
            <h1>Configurações</h1>
            <p>Gerencie suas configurações de conta e conectores.</p>
          </div>
        </header>

        <div className="settings-shell">
          <aside className="settings-nav">
            <button
              className={`settings-nav-item ${tab === 'general' ? 'active' : ''}`}
              onClick={() => {
                setTab('general');
                setSearchParams({ tab: 'general' });
              }}
            >
              <ShieldCheck size={16} />
              Geral
            </button>
            <button
              className={`settings-nav-item ${tab === 'connectors' ? 'active' : ''}`}
              onClick={() => {
                setTab('connectors');
                setSearchParams({ tab: 'connectors' });
              }}
            >
              <PlugZap size={16} />
              Conectores
            </button>
          </aside>

          <section className="settings-panel">
            {isLoading ? (
              <div className="settings-card">
                <div className="settings-card-header">
                  <div>
                    <h2>Carregando</h2>
                    <p>Buscando configuração do conector.</p>
                  </div>
                </div>
              </div>
            ) : tab === 'general' ? (
              <div className="settings-card">
                <div className="settings-card-header">
                  <div>
                    <h2>Perfil</h2>
                    <p>Informações da conta ativa.</p>
                  </div>
                </div>
                <div className="settings-grid">
                  <div className="settings-info-row">
                    <span>Usuário</span>
                    <strong>{user?.name}</strong>
                  </div>
                  <div className="settings-info-row">
                    <span>Email</span>
                    <strong>{user?.email}</strong>
                  </div>
                </div>
              </div>
            ) : (
              <div className="settings-stack">
                <div className="settings-card">
                  <div className="settings-card-header">
                    <div>
                      <h2>Metabase</h2>
                      <p>Configure o site, a API key e a chave secreta de embed para acessar dashboards.</p>
                    </div>
                    <div className={`settings-status ${metabaseReady ? 'ready' : 'idle'}`}>
                      {metabaseReady ? 'Conectado' : 'Não conectado'}
                    </div>
                  </div>

                  <form className="connector-form" onSubmit={handleSave}>
                    <label className="connector-field">
                      <span>Site URL</span>
                      <div className="connector-input-wrap">
                        <Link2 size={15} />
                        <input
                          type="url"
                          placeholder="http://localhost:3000"
                          value={siteUrl}
                          onChange={(e) => setSiteUrl(e.target.value)}
                        />
                      </div>
                    </label>

                    <label className="connector-field">
                      <span>API Key</span>
                      <div className="connector-input-wrap">
                        <KeyRound size={15} />
                        <input
                          type="password"
                          placeholder="Chave API do Metabase"
                          value={apiKey}
                          onChange={(e) => setApiKey(e.target.value)}
                        />
                      </div>
                    </label>

                    <label className="connector-field">
                      <span>Embed Secret Key</span>
                      <div className="connector-input-wrap">
                        <KeyRound size={15} />
                        <input
                          type="password"
                          placeholder="Chave secreta de embedding do Metabase"
                          value={secretKey}
                          onChange={(e) => setSecretKey(e.target.value)}
                        />
                      </div>
                    </label>

                    <div className="connector-actions">
                      <button type="submit" className="connector-save-btn" disabled={isSaving}>
                        <Save size={16} />
                        {isSaving ? 'Salvando...' : 'Salvar Metabase'}
                      </button>
                      <button
                        type="button"
                        className="connector-secondary-btn"
                        onClick={handleRemove}
                      >
                        Remover
                      </button>
                      <button type="button" className="connector-secondary-btn" onClick={() => window.location.reload()}>
                        <RefreshCcw size={16} />
                        Recarregar
                      </button>
                    </div>
                  </form>

                  {statusMsg && <p className="settings-feedback success">{statusMsg}</p>}
                  {errorMsg && <p className="settings-feedback error">{errorMsg}</p>}
                </div>

                <div className="settings-card">
                  <div className="settings-card-header">
                    <div>
                      <h2>Outros conectores</h2>
                      <p>Estrutura pronta para Salesforce, Postgres, BigQuery e outros.</p>
                    </div>
                  </div>
                  <div className="connector-placeholder">
                    <span>Em breve</span>
                    <strong>Novos conectores aparecerão aqui.</strong>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </MainLayout>
  );
}
