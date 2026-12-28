import React, { useState, useEffect, useRef, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import { apiFetch } from '../lib/supabase';
import { createRequestGuard } from '../lib/requestGuard';
import { useOmnichannel } from './NotificationPreviewModal';

interface AIPanelProps {
  date?: string;
  planta?: string;
}

interface ChatMessage {
  role: 'system' | 'user' | 'ai';
  text: string;
  model?: string;
}

const QUICK_PROMPTS = [
  {
    label: '⚡ Eficiência Oficial',
    prompt: 'Qual a Eficiência da Planta oficial para a data e planta selecionadas? Explique a base de cálculo e o status das cargas.',
  },
  {
    label: '📉 Passivo D-1',
    prompt: 'Existe passivo estimado de D-1 para a data selecionada?',
  },
  {
    label: '💰 Custo Oculto (Estimativa)',
    prompt: 'Qual a estimativa paramétrica de custo oculto mensal dos últimos 30 dias?',
  },
  {
    label: '📦 Estoque Crítico',
    prompt: 'Quais itens de estoque estão críticos ou abaixo do mínimo na planta agora?',
  },
];

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

export const AIPanel: React.FC<AIPanelProps> = ({ date, planta }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const guardRef = useRef(createRequestGuard());
  const lastLoadedKeyRef = useRef<string | undefined>(undefined);
  const { broadcastDelays, sending } = useOmnichannel();

  const filterKey = `${date || '__hoje__'}::${planta || '__todas__'}`;

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    window.addEventListener('open-ai', handleOpen);
    return () => window.removeEventListener('open-ai', handleOpen);
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  const loadInitialAnalysis = useCallback(async () => {
    const token = guardRef.current.next();
    setLoading(true);
    try {
      const res = await apiFetch('/ai/chat', {
        method: 'POST',
        signal: token.signal,
        body: JSON.stringify({
          message:
            'Faça uma análise operacional objetiva da data e planta selecionadas em blocos curtos: (1) Eficiência da Planta oficial (ou informe se está indisponível), (2) Expedições atrasadas/pendentes, (3) Alertas de Estoque, (4) Status operacional e recomendações.',
          date: date || undefined,
          planta: planta || undefined,
        }),
      });
      if (!token.isLatest()) return;
      setMessages([{ role: 'system', text: res.data.answer, model: res.data.model }]);
    } catch (e) {
      if (isAbortError(e) || !token.isLatest()) return;
      const msg = e instanceof Error ? e.message : 'Tente novamente.';
      setMessages([
        {
          role: 'system',
          text: `⚠️ Erro ao consultar o Copiloto IA: ${msg}`,
        },
      ]);
    } finally {
      if (token.isLatest()) {
        setLoading(false);
      }
    }
  }, [date, planta]);

  // Abort pending requests and clear stale messages when filter changes
  useEffect(() => {
    const guard = guardRef.current;
    if (lastLoadedKeyRef.current !== undefined && lastLoadedKeyRef.current !== filterKey) {
      guard.abort();
      setMessages([]);
      setLoading(false);
    }
    if (isOpen && (lastLoadedKeyRef.current !== filterKey || messages.length === 0)) {
      lastLoadedKeyRef.current = filterKey;
      loadInitialAnalysis();
    }
    return () => {
      guard.abort();
    };
  }, [isOpen, filterKey, loadInitialAnalysis, messages.length]);

  // Refresh diagnosis when data mutates (e.g. driver delivery confirmation)
  useEffect(() => {
    const onRefresh = () => {
      if (isOpen) {
        loadInitialAnalysis();
      } else {
        lastLoadedKeyRef.current = undefined;
      }
    };
    window.addEventListener('data-refresh', onRefresh);
    return () => window.removeEventListener('data-refresh', onRefresh);
  }, [isOpen, loadInitialAnalysis]);

  const askQuestion = async (questionText: string) => {
    const clean = questionText.trim();
    if (!clean || loading) return;

    const token = guardRef.current.next();
    setInputValue('');
    setMessages(prev => [...prev, { role: 'user', text: clean }]);
    setLoading(true);

    try {
      const res = await apiFetch('/ai/chat', {
        method: 'POST',
        signal: token.signal,
        body: JSON.stringify({
          message: clean,
          date: date || undefined,
          planta: planta || undefined,
        }),
      });
      if (!token.isLatest()) return;
      setMessages(prev => [...prev, { role: 'ai', text: res.data.answer, model: res.data.model }]);
    } catch (e) {
      if (isAbortError(e) || !token.isLatest()) return;
      const msg = e instanceof Error ? e.message : 'Instabilidade temporária.';
      setMessages(prev => [
        ...prev,
        { role: 'system', text: `⚠️ Erro ao consultar o Copiloto: ${msg}` },
      ]);
    } finally {
      if (token.isLatest()) {
        setLoading(false);
      }
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await askQuestion(inputValue);
  };

  const renderMessageContent = (text: string, role: string) => {
    if (role === 'user') {
      return <p className="text-sm">{text}</p>;
    }

    const hasAlertAction = text.includes('[ACTION:ALERT_WHATSAPP]');
    const cleanText = text.replace(/\[ACTION:ALERT_WHATSAPP\]/g, '');

    return (
      <div className="flex flex-col gap-2">
        {cleanText.split('\n\n').map((paragraph, i) => {
          const pText = paragraph.trim();
          if (!pText) return null;

          let borderAccent = 'rgba(0, 155, 152, 0.18)';
          let leftBorder = 'var(--color-elis-teal)';

          if (
            pText.includes('⚠️') ||
            pText.includes('🔴') ||
            pText.toLowerCase().includes('atrasada') ||
            pText.toLowerCase().includes('atraso') ||
            pText.toLowerCase().includes('risco')
          ) {
            borderAccent = 'rgba(239, 68, 68, 0.22)';
            leftBorder = 'var(--color-status-danger)';
          } else if (pText.includes('⏰') || pText.includes('ℹ️') || pText.toLowerCase().includes('limite')) {
            borderAccent = 'rgba(245, 158, 11, 0.22)';
            leftBorder = 'var(--color-status-warning)';
          } else if (pText.includes('💰') || pText.toLowerCase().includes('economia')) {
            borderAccent = 'rgba(59, 130, 246, 0.22)';
            leftBorder = 'var(--color-status-info)';
          } else if (pText.includes('✅') || pText.includes('🏆')) {
            borderAccent = 'rgba(16, 185, 129, 0.22)';
            leftBorder = 'var(--color-status-ok)';
          }

          return (
            <div
              key={i}
              className="ai-msg-card"
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                border: `1px solid ${borderAccent}`,
                borderLeft: `3px solid ${leftBorder}`,
                background: 'var(--color-surface-2)',
                transition: 'all 0.2s ease',
              }}
            >
              <div
                className="text-sm leading-relaxed [&_p]:m-0 [&_strong]:font-bold [&_ul]:ml-4 [&_ul]:list-disc [&_li]:my-0.5"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                <ReactMarkdown
                  components={{
                    strong: ({ children }) => (
                      <strong style={{ color: 'var(--color-text-primary)', fontWeight: 700 }}>
                        {children}
                      </strong>
                    ),
                  }}
                >
                  {pText}
                </ReactMarkdown>
              </div>
            </div>
          );
        })}

        {hasAlertAction && (
          <button
            disabled={sending}
            onClick={() => broadcastDelays(date, planta)}
            className="mt-2 w-full py-2.5 px-4 bg-gradient-to-r from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 text-white text-xs font-bold rounded-xl shadow-lg transition-all hover:scale-[1.01] flex justify-center items-center gap-2 disabled:opacity-50"
          >
            <span>📲</span>
            {sending ? 'Acionando Contingência...' : 'Acionar Contingência Omnichannel (Atrasos)'}
          </button>
        )}
      </div>
    );
  };

  return (
    <>
      {isOpen && (
        <div
          className="ai-chat-window fixed inset-x-2.5 bottom-16 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[420px] z-[70] flex flex-col overflow-hidden"
          style={{
            height: 'min(600px, calc(100dvh - 80px))',
            maxHeight: 'calc(100vh - 80px)',
            background: 'var(--color-surface-1)',
            border: '1px solid rgba(0, 155, 152, 0.28)',
            boxShadow: '0 15px 50px rgba(0, 0, 0, 0.45), 0 0 20px rgba(0, 155, 152, 0.12)',
            borderRadius: '16px',
            animation: 'slide-in-from-bottom 0.25s ease-out',
          }}
        >
          {/* Header */}
          <div
            className="ai-chat-header flex justify-between items-center px-3.5 sm:px-5 py-3 sm:py-3.5 border-b shrink-0 gap-2"
            style={{
              background: 'linear-gradient(90deg, var(--color-surface-2), var(--color-surface-1))',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold flex items-center gap-1.5 sm:gap-2 flex-wrap" style={{ color: 'var(--color-elis-teal-light)' }}>
                🤖 Copiloto Industrial Elis
                <span
                  className="text-[9px] px-2 py-0.5 rounded-full font-bold"
                  style={{ background: 'rgba(0,155,152,0.16)', color: 'var(--color-elis-teal-light)' }}
                >
                  FONTE CANÔNICA
                </span>
              </h2>
              <p className="text-[10px] mt-0.5 truncate" style={{ color: 'var(--color-text-muted)' }}>
                {date || 'Hoje'} • Planta: {planta || 'Consolidado'} • Sincronizado com Dashboard
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={loadInitialAnalysis}
                disabled={loading}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-xs transition-colors hover:bg-white/10"
                style={{ color: 'var(--color-text-muted)' }}
                title="Atualizar diagnóstico"
              >
                ↻
              </button>
              <button
                onClick={() => setIsOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors hover:bg-red-500/10 hover:text-red-400"
                style={{ color: 'var(--color-text-muted)' }}
                aria-label="Fechar Copiloto"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 min-h-0">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <span
                  className="text-[10px] mb-1 mx-1 uppercase tracking-wider font-bold"
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  {msg.role === 'user'
                    ? 'Você'
                    : msg.role === 'system'
                    ? '📊 Diagnóstico Canônico'
                    : '🤖 Copiloto Elis'}
                </span>

                <div
                  className={`max-w-[92%] ${
                    msg.role === 'user' ? 'p-3 rounded-2xl rounded-tr-sm shadow-md' : 'w-full'
                  }`}
                  style={
                    msg.role === 'user'
                      ? { background: 'var(--color-elis-teal)', color: 'white' }
                      : undefined
                  }
                >
                  {renderMessageContent(msg.text, msg.role)}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex flex-col items-start">
                <span className="text-[10px] mb-1 ml-1 uppercase tracking-wider font-bold" style={{ color: 'var(--color-text-muted)' }}>
                  🤖 Copiloto Elis
                </span>
                <div
                  className="flex items-center gap-2 p-4 rounded-2xl rounded-tl-sm w-3/4 shadow-md"
                  style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
                >
                  <div className="w-2 h-2 bg-[#00C9C5] rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <div className="w-2 h-2 bg-[#00C9C5] rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <div className="w-2 h-2 bg-[#00C9C5] rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* 1-Click Suggestions */}
          <div
            className="px-3.5 py-2 flex gap-1.5 overflow-x-auto shrink-0 border-t"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--color-surface-1)' }}
          >
            {QUICK_PROMPTS.map(item => (
              <button
                key={item.label}
                disabled={loading}
                onClick={() => askQuestion(item.prompt)}
                className="whitespace-nowrap px-3 py-1.5 rounded-full text-[10px] font-semibold transition-all hover:scale-105 disabled:opacity-50"
                style={{
                  background: 'var(--color-surface-2)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--color-text-primary)',
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Input Footer */}
          <div className="ai-chat-footer px-4 pb-3 pt-2 shrink-0" style={{ background: 'var(--color-surface-1)' }}>
            <form onSubmit={handleSend} className="relative">
              <input
                type="text"
                value={inputValue}
                onChange={e => setInputValue(e.target.value)}
                placeholder="Pergunte sobre eficiência, atrasos ou estoque..."
                className="ai-chat-input w-full text-xs sm:text-sm rounded-full pl-4 pr-12 py-2.5 focus:outline-none transition-colors"
                style={{
                  background: 'var(--color-surface-2)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--color-text-primary)',
                }}
                disabled={loading}
              />
              <button
                type="submit"
                disabled={!inputValue.trim() || loading}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-full bg-[#009B98] text-white hover:bg-[#00C9C5] disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-md"
              >
                <svg className="w-4 h-4 ml-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
