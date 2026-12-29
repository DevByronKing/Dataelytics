import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth, getDefaultRoute } from '../contexts/AuthContext';
import { API_BASE } from '../lib/supabase';
import { useLanguage } from '../i18n/LanguageContext';
import type { TKey } from '../i18n/translations';
import LanguageSelect from '../components/LanguageSelect';
import elisLogo from '../assets/elis-logo.png';

type Mode = 'login' | 'solicitar' | 'status';

/* ─── Inline icons (no external deps) ─── */
const Icon = {
  user: <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2c-4.4 0-8 2.2-8 5v1.5h16V19c0-2.8-3.6-5-8-5z" /></svg>,
  mail: <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm9 7.2L4 7.3V17h16V7.3l-8 4.9zM19.2 7H4.8L12 11.4 19.2 7z" /></svg>,
  lock: <svg viewBox="0 0 24 24" fill="currentColor"><path d="M17 9V7A5 5 0 0 0 7 7v2H5v12h14V9h-2zm-8-2a3 3 0 0 1 6 0v2H9V7zm3 10a2 2 0 1 1 0-4 2 2 0 0 1 0 4z" /></svg>,
  note: <svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 4h16v12H7l-3 3V4zm3 4v2h10V8H7zm0 4v2h7v-2H7z" /></svg>,
  eye: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>,
  eyeOff: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7c1.6 0 3-.4 4.3-1M9.9 9.9a3 3 0 0 0 4.2 4.2" /></svg>,
  shield: <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l8 3v6c0 5-3.4 9.6-8 11-4.6-1.4-8-6-8-11V5l8-3zm-1 13.4l6-6-1.4-1.4-4.6 4.6-2.2-2.2L7.4 12l3.6 3.4z" /></svg>,
  clock: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
  device: <svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm0 3v13h10V5H7zm5 14.2a1 1 0 1 0 0 2 1 1 0 0 0 0-2z" /></svg>,
  spark: <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9L12 2zm7 11l.9 2.6 2.6.9-2.6.9L19 20l-.9-2.6-2.6-.9 2.6-.9L19 13z" /></svg>,
};

export default function Login() {
  const navigate = useNavigate();
  const { login, isAuthenticated, user } = useAuth();
  const { t, locale } = useLanguage();

  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [nome, setNome] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [statusResult, setStatusResult] = useState<{ status: string; mensagem_resposta: string | null; created_at: string } | null>(null);

  useEffect(() => {
    if (isAuthenticated && user) {
      navigate(getDefaultRoute(user.perfil), { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  const switchMode = (m: Mode) => {
    setMode(m);
    setError('');
    setSuccess('');
    setStatusResult(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    const result = await login(email.trim(), senha);
    setLoading(false);
    if (!result.success) setError(result.error || t('login.invalid'));
  };

  const handleSolicitar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/auth/solicitar-acesso`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome, email: email.trim(), senha, justificativa }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail || 'Error');
      } else {
        setSuccess(data.message || t('login.requestSent'));
        setNome(''); setEmail(''); setSenha(''); setJustificativa('');
      }
    } catch {
      setError(t('login.offline'));
    } finally {
      setLoading(false);
    }
  };

  const handleCheckStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusResult(null);
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/auth/solicitacoes/status?email=${encodeURIComponent(email.trim())}`);
      const data = await res.json();
      if (!res.ok) setError(data.detail || 'Error');
      else setStatusResult(data.data);
    } catch {
      setError(t('login.offline'));
    } finally {
      setLoading(false);
    }
  };

  const titles: Record<Mode, [TKey, TKey]> = {
    login: ['login.title', 'login.subtitle'],
    solicitar: ['login.titleRequest', 'login.subtitleRequest'],
    status: ['login.titleStatus', 'login.subtitleStatus'],
  };

  const statusColor = (s: string) =>
    s === 'aprovada' ? '#10b981' : s === 'rejeitada' ? '#ef4444' : '#d97706';

  const Spinner = () => <span className="lg-spinner" />;

  return (
    <div className="lg-root">
      {/* ═══════════ LEFT — Brand panel ═══════════ */}
      <section className="lg-brand">
        <div className="lg-brand-shape lg-shape-1" />
        <div className="lg-brand-shape lg-shape-2" />
        <div className="lg-brand-chevrons" aria-hidden="true">
          <span /><span /><span />
        </div>

        <div className="lg-brand-content">
          <div className="lg-logo">
            <div className="lg-logo-badge">
              <img src={elisLogo} alt="Elis" />
            </div>
            <div className="lg-logo-text">
              <small>REGIONAL CNN</small>
              <strong>Elis Sync</strong>
            </div>
          </div>

          <h1 className="lg-welcome">{t('login.welcome')}</h1>
          <p className="lg-welcome-sub">{t('login.welcomeSub')}</p>

          <ul className="lg-features">
            <li><span className="lg-feat-icon">{Icon.shield}</span>{t('login.feat1')}</li>
            <li><span className="lg-feat-icon">{Icon.clock}</span>{t('login.feat2')}</li>
            <li><span className="lg-feat-icon">{Icon.device}</span>{t('login.feat3')}</li>
            <li><span className="lg-feat-icon">{Icon.spark}</span>{t('login.feat4')}</li>
          </ul>
        </div>
      </section>

      {/* ═══════════ RIGHT — Form panel ═══════════ */}
      <section className="lg-form-panel">
        <div className="lg-form-wrap" key={mode}>
          <header className="lg-form-head">
            <h2>{t(titles[mode][0])}</h2>
            <span className="lg-underline" />
            <p>{t(titles[mode][1])}</p>
          </header>

          {/* Language — first field, like MyElis */}
          <div className="lg-field-block">
            <LanguageSelect variant="field" />
          </div>

          {error && <div className="lg-alert lg-alert-error">⚠️ {error}</div>}
          {success && <div className="lg-alert lg-alert-success">✅ {success}</div>}

          {/* ─── Login ─── */}
          {mode === 'login' && (
            <form onSubmit={handleLogin} className="lg-form">
              <label className="lg-input">
                <span className="lg-input-icon">{Icon.user}</span>
                <input type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} placeholder={t('login.emailPh')} aria-label={t('login.email')} required />
              </label>
              <label className="lg-input">
                <span className="lg-input-icon">{Icon.lock}</span>
                <input type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={senha} onChange={e => setSenha(e.target.value)} placeholder={t('login.password')} aria-label={t('login.password')} required />
                <button type="button" className="lg-eye" onClick={() => setShowPassword(!showPassword)} tabIndex={-1} title={showPassword ? t('login.hidePassword') : t('login.showPassword')}>
                  {showPassword ? Icon.eyeOff : Icon.eye}
                </button>
              </label>
              <button type="submit" disabled={loading} className="lg-submit">
                {loading ? <><Spinner /> {t('login.authenticating')}</> : t('login.submit')}
              </button>
            </form>
          )}

          {/* ─── Access request ─── */}
          {mode === 'solicitar' && (
            <form onSubmit={handleSolicitar} className="lg-form">
              <label className="lg-input">
                <span className="lg-input-icon">{Icon.user}</span>
                <input type="text" value={nome} onChange={e => setNome(e.target.value)} placeholder={t('login.fullNamePh')} aria-label={t('login.fullName')} required />
              </label>
              <label className="lg-input">
                <span className="lg-input-icon">{Icon.mail}</span>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={t('login.emailPh')} aria-label={t('login.email')} required />
              </label>
              <label className="lg-input">
                <span className="lg-input-icon">{Icon.lock}</span>
                <input type="password" value={senha} onChange={e => setSenha(e.target.value)} placeholder={t('login.desiredPassword')} aria-label={t('login.desiredPassword')} required minLength={4} />
              </label>
              <label className="lg-input lg-textarea">
                <span className="lg-input-icon">{Icon.note}</span>
                <textarea value={justificativa} onChange={e => setJustificativa(e.target.value)} placeholder={t('login.justificationPh')} aria-label={t('login.justification')} rows={3} />
              </label>
              <button type="submit" disabled={loading} className="lg-submit">
                {loading ? <><Spinner /> {t('login.sending')}</> : t('login.sendRequest')}
              </button>
            </form>
          )}

          {/* ─── Status check ─── */}
          {mode === 'status' && (
            <>
              <form onSubmit={handleCheckStatus} className="lg-form">
                <label className="lg-input">
                  <span className="lg-input-icon">{Icon.mail}</span>
                  <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={t('login.emailPh')} aria-label={t('login.email')} required />
                </label>
                <button type="submit" disabled={loading || !email} className="lg-submit">
                  {loading ? <><Spinner /> {t('login.checking')}</> : t('login.checkStatus')}
                </button>
              </form>

              {statusResult && (
                <div className="lg-status-card">
                  <p className="lg-status-title">{t('login.result')}</p>
                  <div className="flex items-center gap-3 mb-3">
                    <span className="lg-status-badge" style={{ color: statusColor(statusResult.status), background: `${statusColor(statusResult.status)}1a` }}>
                      {(['aprovada', 'rejeitada', 'pendente'].includes(statusResult.status)
                        ? t(`status.${statusResult.status}` as TKey)
                        : statusResult.status)}
                    </span>
                    <span className="text-xs text-slate-500">{new Date(statusResult.created_at).toLocaleDateString(locale)}</span>
                  </div>
                  {statusResult.mensagem_resposta && (
                    <div className="lg-status-msg">
                      <small>{t('login.managerMsg')}</small>
                      <p>"{statusResult.mensagem_resposta}"</p>
                    </div>
                  )}
                  {statusResult.status === 'aprovada' && (
                    <button onClick={() => switchMode('login')} className="lg-link mt-3">{t('login.goLogin')}</button>
                  )}
                </div>
              )}
            </>
          )}

          {/* ─── Secondary actions ─── */}
          <div className="lg-secondary">
            {mode === 'login' ? (
              <>
                <span>{t('login.noAccount')}</span>
                <span className="lg-secondary-links">
                  <button type="button" className="lg-link" onClick={() => switchMode('solicitar')}>{t('login.requestLink')}</button>
                  <span className="lg-dot" aria-hidden="true">•</span>
                  <button type="button" className="lg-link" onClick={() => switchMode('status')}>{t('login.statusLink')}</button>
                </span>
              </>
            ) : (
              <button type="button" className="lg-link" onClick={() => switchMode('login')}>{t('login.backLogin')}</button>
            )}
          </div>
        </div>

        <footer className="lg-footer">
          <span>© {new Date().getFullYear()} Elis Brasil</span>
          <span>🔒 HMAC-SHA256 · v3.0</span>
        </footer>
      </section>
    </div>
  );
}
