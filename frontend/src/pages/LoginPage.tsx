import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Mail, Lock, User, Eye, EyeOff, AlertCircle, Zap } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { t } from '../i18n';
import { LoginLogosViz } from '../components/login/LoginLogosViz';
import './LoginPage.css';

type Tab = 'login' | 'register';
type StrengthLabel = '' | 'weak' | 'medium' | 'strong';

function getPasswordStrength(password: string): { level: number; label: StrengthLabel } {
  if (password.length === 0) return { level: 0, label: '' };
  if (password.length < 6) return { level: 1, label: 'weak' };
  if (password.length < 10 || !/[0-9]/.test(password)) return { level: 2, label: 'medium' };
  return { level: 3, label: 'strong' };
}

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { login, register, settings } = useAuth();
  const language = settings.language;

  const [tab, setTab] = useState<Tab>(() =>
    searchParams.get('tab') === 'register' ? 'register' : 'login'
  );
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const strength = getPasswordStrength(password);
  const strengthClass =
    strength.level === 1 ? 'weak' : strength.level === 2 ? 'medium' : strength.level === 3 ? 'strong' : '';
  const strengthLabel =
    strength.label === 'weak'
      ? t(language, 'strength.weak')
      : strength.label === 'medium'
        ? t(language, 'strength.medium')
        : strength.label === 'strong'
          ? t(language, 'strength.strong')
          : '';

  function switchTab(nextTab: Tab) {
    setTab(nextTab);
    setErrorMsg('');
    setPassword('');
    setConfirmPassword('');
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg('');

    if (tab === 'register') {
      if (name.trim().length < 2) {
        setErrorMsg(t(language, 'login.nameMin'));
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setErrorMsg(t(language, 'login.invalidEmail'));
        return;
      }
      if (password.length < 6) {
        setErrorMsg(t(language, 'login.passwordMin'));
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg(t(language, 'login.passwordMismatch'));
        return;
      }
    }

    setIsLoading(true);

    try {
      if (tab === 'login') {
        await login({ email, password });
      } else {
        await register({ name, email, password });
      }
      navigate('/chat', { replace: true });
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : t(language, 'login.unknownError'));
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-bg">
        <div className="login-blob login-blob-1" />
        <div className="login-blob login-blob-2" />
        <div className="login-blob login-blob-3" />
      </div>

      <LoginLogosViz />

      <div className="login-layout">
      <div className="login-card">
        <div className="login-brand">
          <div className="login-brand-icon">
            <Zap size={20} color="#fff" />
          </div>
          <span className="login-brand-name">Logos</span>
        </div>

        <h1 className="login-heading">
          {tab === 'login' ? t(language, 'login.welcomeBack') : t(language, 'login.createAccount')}
        </h1>
        <p className="login-subheading">
          {tab === 'login' ? t(language, 'login.loginContinue') : t(language, 'login.fillDetails')}
        </p>

        <div className="login-tabs" role="tablist">
          <button
            role="tab"
            id="tab-login"
            aria-selected={tab === 'login'}
            className={`login-tab ${tab === 'login' ? 'active' : ''}`}
            onClick={() => switchTab('login')}
            type="button"
          >
            {t(language, 'login.login')}
          </button>
          <button
            role="tab"
            id="tab-register"
            aria-selected={tab === 'register'}
            className={`login-tab ${tab === 'register' ? 'active' : ''}`}
            onClick={() => switchTab('register')}
            type="button"
          >
            {t(language, 'login.register')}
          </button>
        </div>

        <form className="login-form" onSubmit={handleSubmit} noValidate>
          {tab === 'register' ? (
            <div className="login-field">
              <label className="login-label" htmlFor="input-name">
                {t(language, 'login.username')}
              </label>
              <div className="login-input-wrapper">
                <span className="login-input-icon">
                  <User size={15} />
                </span>
                <input
                  id="input-name"
                  type="text"
                  className="login-input"
                  placeholder={t(language, 'login.yourName')}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="name"
                  required
                />
              </div>
            </div>
          ) : null}

          <div className="login-field">
            <label className="login-label" htmlFor="input-email">
              {t(language, 'login.email')}
            </label>
            <div className="login-input-wrapper">
              <span className="login-input-icon">
                <Mail size={15} />
              </span>
              <input
                id="input-email"
                type="email"
                className="login-input"
                placeholder={t(language, 'login.emailPlaceholder')}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
              />
            </div>
          </div>

          <div className="login-field">
            <label className="login-label" htmlFor="input-password">
              {t(language, 'login.password')}
            </label>
            <div className="login-input-wrapper">
              <span className="login-input-icon">
                <Lock size={15} />
              </span>
              <input
                id="input-password"
                type={showPassword ? 'text' : 'password'}
                className="login-input"
                placeholder={
                  tab === 'login' ? t(language, 'login.yourPassword') : t(language, 'login.minPassword')
                }
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                required
              />
              <button
                type="button"
                className="login-eye-btn"
                aria-label={showPassword ? t(language, 'login.hidePassword') : t(language, 'login.showPassword')}
                onClick={() => setShowPassword((value) => !value)}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>

            {tab === 'register' && password.length > 0 ? (
              <>
                <div className="password-strength">
                  {[1, 2, 3].map((index) => (
                    <div
                      key={index}
                      className={`password-strength-bar ${index <= strength.level ? strengthClass : ''}`}
                    />
                  ))}
                </div>
                <span className={`password-strength-label ${strengthClass}`}>{strengthLabel}</span>
              </>
            ) : null}
          </div>

          {tab === 'register' ? (
            <div className="login-field">
              <label className="login-label" htmlFor="input-confirm">
                {t(language, 'login.confirmPassword')}
              </label>
              <div className="login-input-wrapper">
                <span className="login-input-icon">
                  <Lock size={15} />
                </span>
                <input
                  id="input-confirm"
                  type={showConfirm ? 'text' : 'password'}
                  className={`login-input ${confirmPassword && confirmPassword !== password ? 'error' : ''}`}
                  placeholder={t(language, 'login.repeatPassword')}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="login-eye-btn"
                  aria-label={showConfirm ? t(language, 'login.hidePassword') : t(language, 'login.showPassword')}
                  onClick={() => setShowConfirm((value) => !value)}
                >
                  {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
          ) : null}

          {errorMsg ? (
            <div className="login-error" role="alert">
              <AlertCircle size={15} />
              <span>{errorMsg}</span>
            </div>
          ) : null}

          <button id="btn-auth-submit" type="submit" className="login-btn" disabled={isLoading}>
            {isLoading ? (
              <>
                <div className="login-spinner" />
                {tab === 'login' ? t(language, 'login.signingIn') : t(language, 'login.creatingAccount')}
              </>
            ) : tab === 'login' ? (
              t(language, 'login.login')
            ) : (
              t(language, 'login.register')
            )}
          </button>
        </form>
      </div>
      </div>
    </div>
  );
}

