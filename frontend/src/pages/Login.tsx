import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth, getPrimaryOperationalRoute } from '../contexts/AuthContext';
import { API_BASE } from '../lib/supabase';
import elisLogo from '../assets/elis-logo.png';

type Mode = 'login' | 'solicitar' | 'status';

const DEMO_PROFILES = [
  { label: '👑 Gestor', email: 'gestor@elis.com', pass: 'elis2026', desc: 'Visão 360° + ROI' },
  { label: '🚚 Expedidor', email: 'expedidor@elis.com', pass: 'elis2026', desc: 'Doca + RFID + Estoque' },
  { label: '👤 Operador', email: 'usuario@elis.com', pass: 'elis2026', desc: 'Modo TV + NPS' },
];

export default function Login() {
  const navigate = useNavigate();
  const { login, isAuthenticated, user } = useAuth();

  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [nome, setNome] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isLight, setIsLight] = useState(() => localStorage.getItem('theme') === 'light');

  const [statusResult, setStatusResult] = useState<{
    status: string;
    mensagem_resposta: string | null;
    created_at: string;
  } | null>(null);

  useEffect(() => {
    if (isAuthenticated && user) {
      navigate(getPrimaryOperationalRoute(user.perfil), { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  useEffect(() => {
    localStorage.setItem('theme', isLight ? 'light' : 'dark');
    if (isLight) {
      document.documentElement.classList.add('light');
    } else {
      document.documentElement.classList.remove('light');
    }
  }, [isLight]);

  const executeLogin = async (targetEmail: string, targetPass: string) => {
    setError('');
    setLoading(true);
    const result = await login(targetEmail.trim(), targetPass);
    setLoading(false);
    if (!result.success) {
      setError(result.error || 'Credenciais inválidas');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeLogin(email, senha);
  };

  const handleQuickDemo = async (demoEmail: string, demoPass: string) => {
    setEmail(demoEmail);
    setSenha(demoPass);
    await executeLogin(demoEmail, demoPass);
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
        setError(data.detail || 'Erro ao enviar solicitação');
      } else {
        setSuccess(data.message || 'Solicitação enviada!');
        setNome('');
        setEmail('');
        setSenha('');
        setJustificativa('');
      }
    } catch {
      setError('Servidor indisponível.');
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
      if (!res.ok) {
        setError(data.detail || 'Erro ao buscar status');
      } else {
        setStatusResult(data.data);
      }
    } catch {
      setError('Servidor indisponível.');
    } finally {
      setLoading(false);
    }
  };

  const bg = isLight ? '#F0F7F4' : '#050810';
  const cardBg = isLight ? 'rgba(255,255,255,0.94)' : 'rgba(11, 17, 32, 0.88)';
  const cardBorder = isLight ? 'rgba(0,155,152,0.18)' : 'rgba(0, 155, 152, 0.24)';
  const inputBg = isLight ? 'rgba(240,250,244,0.9)' : 'rgba(26, 34, 53, 0.85)';
  const inputBorder = isLight ? 'rgba(0,155,152,0.18)' : 'rgba(100, 116, 139, 0.28)';
  const textPrimary = isLight ? '#0F172A' : '#F1F5F9';
  const textSecondary = isLight ? '#475569' : '#94A3B8';
  const textMuted = isLight ? '#64748B' : '#64748B';
  const footerBorder = isLight ? 'rgba(0,155,152,0.12)' : 'rgba(100, 116, 139, 0.18)';

  const inputStyle = {
    background: inputBg,
    border: `1px solid ${inputBorder}`,
    color: textPrimary,
  };

  return (
    <div className="min-h-screen min-h-[100dvh] flex items-center justify-center relative overflow-hidden py-10 sm:py-8 px-3 sm:px-4" style={{ background: bg, transition: 'background 0.4s' }}>
      <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[60%] rounded-full blur-[130px] pointer-events-none" style={{ background: '#009B98', opacity: isLight ? 0.08 : 0.14 }} />
      <div className="absolute bottom-[-20%] right-[-10%] w-[40%] h-[50%] rounded-full blur-[130px] pointer-events-none" style={{ background: '#002D72', opacity: isLight ? 0.06 : 0.12 }} />

      <button
        onClick={() => setIsLight(!isLight)}
        className="absolute top-3 right-3 sm:top-6 sm:right-6 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-all hover:scale-110"
        style={{
          background: isLight ? 'rgba(15,23,42,0.06)' : 'rgba(255,255,255,0.08)',
          border: `1px solid ${isLight ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.1)'}`,
        }}
        title={isLight ? 'Modo Escuro' : 'Modo Claro'}
      >
        <span className="text-base sm:text-lg">{isLight ? '🌙' : '☀️'}</span>
      </button>

      <div className="relative z-10 w-full max-w-md">
        <div
          className="rounded-2xl p-5 sm:p-8 backdrop-blur-md shadow-2xl"
          style={{
            background: cardBg,
            border: `1px solid ${cardBorder}`,
            boxShadow: `0 24px 64px rgba(0, 0, 0, ${isLight ? '0.08' : '0.45'})`,
          }}
        >
          <div className="flex flex-col items-center mb-5 sm:mb-6 text-center">
            <img src={elisLogo} alt="Elis Logo" className="w-14 h-14 sm:w-16 sm:h-16 object-contain mb-2.5 sm:mb-3 drop-shadow-[0_0_20px_rgba(0,155,152,0.4)]" />
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-widest m-0" style={{ color: textPrimary }}>DATAELYTICS</h1>
            <p className="text-[10px] sm:text-[11px] mt-1 tracking-wider font-semibold" style={{ color: '#009B98' }}>
              INTELIGÊNCIA OPERACIONAL • REGIONAL CNN
            </p>
          </div>

          <div
            className="flex rounded-lg mb-5 p-1 overflow-x-auto whitespace-nowrap"
            style={{ background: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.04)' }}
          >
            {(['login', 'solicitar', 'status'] as const).map(m => (
              <button
                key={m}
                onClick={() => {
                  setMode(m);
                  setError('');
                  setSuccess('');
                  setStatusResult(null);
                }}
                className="flex-1 py-2 px-3 rounded-md text-[11px] font-bold tracking-wider uppercase transition-all"
                style={{
                  background: mode === m ? '#009B98' : 'transparent',
                  color: mode === m ? '#fff' : textSecondary,
                  boxShadow: mode === m ? '0 2px 8px rgba(0,155,152,0.3)' : 'none',
                }}
              >
                {m === 'login' ? 'Entrar' : m === 'solicitar' ? 'Solicitar' : 'Status'}
              </button>
            ))}
          </div>

          {error && (
            <div
              className="mb-4 p-3 rounded-lg text-xs font-medium flex items-center gap-2"
              style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#ef4444' }}
            >
              ⚠️ {error}
            </div>
          )}
          {success && (
            <div
              className="mb-4 p-3 rounded-lg text-xs font-medium flex items-center gap-2"
              style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', color: '#10b981' }}
            >
              ✅ {success}
            </div>
          )}

          {mode === 'login' && (
            <>
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider mb-1.5" style={{ color: textSecondary }}>
                    E-mail Corporativo
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="seu.email@elis.com"
                    required
                    className="w-full px-4 py-2.5 rounded-lg text-sm outline-none transition-all focus:ring-2 focus:ring-[#009B98]"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider mb-1.5" style={{ color: textSecondary }}>
                    Senha
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={senha}
                      onChange={e => setSenha(e.target.value)}
                      placeholder="••••••••"
                      required
                      className="w-full px-4 py-2.5 rounded-lg text-sm outline-none transition-all focus:ring-2 focus:ring-[#009B98] pr-12"
                      style={inputStyle}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-base opacity-60 hover:opacity-100 transition-opacity"
                      tabIndex={-1}
                    >
                      {showPassword ? '🙈' : '👁️'}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-lg font-bold text-white transition-all hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50"
                  style={{
                    background: loading ? (isLight ? '#94a3b8' : '#1e293b') : 'linear-gradient(135deg, #009B98, #002D72)',
                    boxShadow: loading ? 'none' : '0 4px 20px rgba(0,155,152,0.3)',
                  }}
                >
                  {loading ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Autenticando...
                    </span>
                  ) : (
                    'Entrar no Sistema'
                  )}
                </button>
              </form>

              {/* Quick Demo Role Switcher */}
              <div className="mt-5 pt-4 border-t" style={{ borderColor: footerBorder }}>
                <p className="text-[10px] font-bold uppercase tracking-wider text-center mb-2.5" style={{ color: textMuted }}>
                  ⚡ Acesso Rápido por Perfil (Apresentação)
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {DEMO_PROFILES.map(p => (
                    <button
                      key={p.email}
                      type="button"
                      disabled={loading}
                      onClick={() => handleQuickDemo(p.email, p.pass)}
                      className="p-2 rounded-lg text-center transition-all hover:scale-[1.03] disabled:opacity-50"
                      style={{
                        background: inputBg,
                        border: `1px solid ${inputBorder}`,
                      }}
                    >
                      <span className="block text-[11px] font-bold" style={{ color: textPrimary }}>
                        {p.label}
                      </span>
                      <span className="block text-[9px] mt-0.5 truncate" style={{ color: textMuted }}>
                        {p.desc}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {mode === 'solicitar' && (
            <form onSubmit={handleSolicitar} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider mb-1" style={{ color: textSecondary }}>
                  Nome Completo
                </label>
                <input
                  type="text"
                  value={nome}
                  onChange={e => setNome(e.target.value)}
                  placeholder="Seu nome"
                  required
                  className="w-full px-4 py-2.5 rounded-lg text-sm outline-none focus:ring-2 focus:ring-[#009B98]"
                  style={inputStyle}
                />
              </div>
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider mb-1" style={{ color: textSecondary }}>
                  E-mail
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="seu.email@elis.com"
                  required
                  className="w-full px-4 py-2.5 rounded-lg text-sm outline-none focus:ring-2 focus:ring-[#009B98]"
                  style={inputStyle}
                />
              </div>
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider mb-1" style={{ color: textSecondary }}>
                  Senha desejada
                </label>
                <input
                  type="password"
                  value={senha}
                  onChange={e => setSenha(e.target.value)}
                  placeholder="Mínimo 4 caracteres"
                  required
                  minLength={4}
                  className="w-full px-4 py-2.5 rounded-lg text-sm outline-none focus:ring-2 focus:ring-[#009B98]"
                  style={inputStyle}
                />
              </div>
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider mb-1" style={{ color: textSecondary }}>
                  Área / Planta <span className="opacity-50">(opcional)</span>
                </label>
                <textarea
                  value={justificativa}
                  onChange={e => setJustificativa(e.target.value)}
                  placeholder="Ex: Supervisor de Expedição — Planta CNN"
                  rows={2}
                  className="w-full px-4 py-2 rounded-lg text-sm outline-none focus:ring-2 focus:ring-[#009B98] resize-none"
                  style={inputStyle}
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-lg font-bold text-white transition-all hover:scale-[1.01] disabled:opacity-50"
                style={{
                  background: 'linear-gradient(135deg, #009B98, #002D72)',
                  boxShadow: '0 4px 20px rgba(0,155,152,0.3)',
                }}
              >
                {loading ? 'Enviando...' : '📩 Solicitar Credencial'}
              </button>
            </form>
          )}

          {mode === 'status' && (
            <div className="space-y-4">
              <form onSubmit={handleCheckStatus} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider mb-2" style={{ color: textSecondary }}>
                    E-mail da Solicitação
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="seu.email@elis.com"
                    required
                    className="w-full px-4 py-3 rounded-lg text-sm outline-none transition-all focus:ring-2 focus:ring-[#009B98]"
                    style={inputStyle}
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading || !email}
                  className="w-full py-3 rounded-lg font-bold text-white transition-all hover:scale-[1.01] disabled:opacity-50"
                  style={{
                    background: 'linear-gradient(135deg, #009B98, #002D72)',
                    boxShadow: '0 4px 20px rgba(0,155,152,0.3)',
                  }}
                >
                  {loading ? 'Consultando...' : '🔍 Consultar Status'}
                </button>
              </form>

              {statusResult && (
                <div
                  className="mt-4 p-4 rounded-xl"
                  style={{ background: isLight ? 'rgba(0,0,0,0.02)' : 'rgba(255,255,255,0.02)', border: `1px solid ${inputBorder}` }}
                >
                  <div className="flex items-center justify-between mb-3">
                    <span
                      className="px-3 py-1 rounded-full text-xs font-bold uppercase"
                      style={{
                        background:
                          statusResult.status === 'aprovada'
                            ? 'rgba(16,185,129,0.12)'
                            : statusResult.status === 'rejeitada'
                            ? 'rgba(239,68,68,0.12)'
                            : 'rgba(234,179,8,0.12)',
                        color:
                          statusResult.status === 'aprovada'
                            ? '#10b981'
                            : statusResult.status === 'rejeitada'
                            ? '#ef4444'
                            : '#eab308',
                      }}
                    >
                      {statusResult.status}
                    </span>
                    <span className="text-[10px] font-mono" style={{ color: textMuted }}>
                      {new Date(statusResult.created_at).toLocaleDateString('pt-BR')}
                    </span>
                  </div>

                  {statusResult.mensagem_resposta && (
                    <div
                      className="p-3 rounded-lg"
                      style={{
                        background: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.04)',
                        borderLeft: '3px solid #009B98',
                      }}
                    >
                      <p className="text-[10px] font-bold uppercase mb-1" style={{ color: textMuted }}>
                        Parecer da Gestão:
                      </p>
                      <p className="text-xs italic" style={{ color: textPrimary }}>
                        "{statusResult.mensagem_resposta}"
                      </p>
                    </div>
                  )}

                  {statusResult.status === 'aprovada' && (
                    <button
                      onClick={() => setMode('login')}
                      className="mt-3 text-xs font-bold w-full text-center hover:underline"
                      style={{ color: '#009B98' }}
                    >
                      Ir para Login →
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div
            className="mt-5 pt-3.5 border-t flex justify-between items-center text-[10px] font-mono"
            style={{ borderColor: footerBorder, color: textMuted }}
          >
            <span>PBKDF2-SHA256 • RBAC</span>
            <span>v2.5.0</span>
          </div>
        </div>
      </div>
    </div>
  );
}
