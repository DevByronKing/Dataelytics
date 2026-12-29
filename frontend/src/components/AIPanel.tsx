import React, { useState, useEffect, useRef, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import { apiFetch } from '../lib/supabase';
import { createRequestGuard } from '../lib/requestGuard';
import { useOmnichannel } from './NotificationPreviewModal';
import { useLanguage } from '../i18n/LanguageContext';
import type { TKey } from '../i18n/translations';

interface AIPanelProps {
  date?: string;
  planta?: string;
  plantaLabel?: string;
}

interface ChatMessage {
  role: 'system' | 'user' | 'ai';
  text: string;
  model?: string;
}

const QUICK_PROMPTS: { label: TKey; prompt: TKey }[] = [
  { label: 'ai.quickEfficiency', prompt: 'ai.quickEfficiencyPrompt' },
  { label: 'ai.quickSystem', prompt: 'ai.quickSystemPrompt' },
  { label: 'ai.quickClients', prompt: 'ai.quickClientsPrompt' },
  { label: 'ai.quickD1', prompt: 'ai.quickD1Prompt' },
  { label: 'ai.quickCost', prompt: 'ai.quickCostPrompt' },
  { label: 'ai.quickStock', prompt: 'ai.quickStockPrompt' },
];

const prewarmCache = new Map<string, ChatMessage>();

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

export const AIPanel: React.FC<AIPanelProps> = ({ date, planta, plantaLabel }) => {
  const { t, lang } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const guardRef = useRef(createRequestGuard());
  const activeKeyRef = useRef<string>('');
  const { broadcastDelays, openComposer, sending } = useOmnichannel();

  const filterKey = `${date || '__hoje__'}::${planta || '__todas__'}::${plantaLabel || ''}::${lang}`;
  activeKeyRef.current = filterKey;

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

  const fetchInstantBriefing = useCallback(
    async (signal?: AbortSignal): Promise<ChatMessage> => {
      const params = new URLSearchParams({ fast: 'true', language: lang });
      if (date) params.set('date', date);
      if (planta) params.set('planta', planta);
      if (plantaLabel) params.set('planta_nome', plantaLabel);
      const res = await apiFetch<{ data: { insights: string; model?: string } }>(
        `/ai/insights?${params.toString()}`,
        { signal }
      );
      const msg: ChatMessage = {
        role: 'system',
        text: res.data.insights,
        model: res.data.model || 'instant-canonical',
      };
      prewarmCache.set(filterKey, msg);
      return msg;
    },
    [date, filterKey, lang, planta, plantaLabel]
  );

  const loadInitialAnalysis = useCallback(
    async (forceNetwork = false) => {
      if (!forceNetwork) {
        const cached = prewarmCache.get(filterKey);
        if (cached) {
          setMessages([cached]);
          setLoading(false);
          return;
        }
      }

      const token = guardRef.current.next();
      setLoading(true);
      try {
        const msg = await fetchInstantBriefing(token.signal);
        if (!token.isLatest()) return;
        setMessages([msg]);
      } catch (e) {
        if (isAbortError(e) || !token.isLatest()) return;
        const errMsg = e instanceof Error ? e.message : t('ai.tryAgain');
        setMessages([{ role: 'system', text: `⚠️ ${t('ai.requestError')}: ${errMsg}` }]);
      } finally {
        if (token.isLatest()) {
          setLoading(false);
        }
      }
    },
    [fetchInstantBriefing, filterKey, t]
  );

  // Background pre-warm so opening the Copilot is instantaneous (0ms perceived delay)
  useEffect(() => {
    const cached = prewarmCache.get(filterKey);
    if (isOpen) {
      if (cached) {
        setMessages(prev => (prev.length > 0 && prev[0].text === cached.text ? prev : [cached]));
      } else {
        setMessages([]);
        loadInitialAnalysis(true);
      }
      return;
    }

    setMessages(cached ? [cached] : []);
    setInputValue('');
    setLoading(false);

    if (cached) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchInstantBriefing(controller.signal)
        .then(msg => {
          if (activeKeyRef.current === filterKey) {
            setMessages(prev => (prev.length === 0 ? [msg] : prev));
          }
        })
        .catch(() => {});
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [filterKey, isOpen, fetchInstantBriefing, loadInitialAnalysis]);

  // Refresh diagnosis when operational data mutates
  useEffect(() => {
    const onRefresh = () => {
      prewarmCache.delete(filterKey);
      if (isOpen) {
        loadInitialAnalysis(true);
      }
    };
    window.addEventListener('data-refresh', onRefresh);
    return () => window.removeEventListener('data-refresh', onRefresh);
  }, [filterKey, isOpen, loadInitialAnalysis]);

  const askQuestion = async (questionText: string) => {
    const clean = questionText.trim();
    if (!clean || loading) return;

    const conversationHistory = messages
      .filter(message => message.role !== 'system' || !message.text.startsWith('⚠️'))
      .slice(-8)
      .map(message => ({
        role: message.role === 'user' ? ('user' as const) : ('assistant' as const),
        content: message.text,
      }));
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
          planta_nome: plantaLabel || undefined,
          language: lang,
          conversation_history: conversationHistory,
        }),
      });
      if (!token.isLatest()) return;
      setMessages(prev => [...prev, { role: 'ai', text: res.data.answer, model: res.data.model }]);
    } catch (e) {
      if (isAbortError(e) || !token.isLatest()) return;
      const msg = e instanceof Error ? e.message : t('ai.tryAgain');
      setMessages(prev => [
        ...prev,
        { role: 'system', text: `⚠️ ${t('ai.requestError')}: ${msg}` },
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
          } else if (pText.includes('💰') || pText.includes('🏛️') || pText.toLowerCase().includes('economia')) {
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-1">
            <button
              type="button"
              disabled={sending}
              onClick={() => broadcastDelays(date, planta)}
              className="py-2.5 px-3 bg-gradient-to-r from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 text-white text-[11px] font-bold rounded-xl shadow-md transition-all hover:scale-[1.01] flex justify-center items-center gap-1.5 disabled:opacity-50"
            >
              <span>📲</span>
              {sending ? t('ai.alertSending') : t('ai.alertAction')}
            </button>
            <button
              type="button"
              onClick={() =>
                openComposer({
                  titulo: `Diagnóstico Copiloto IA — ${plantaLabel || planta || 'Regional CNN'}`,
                  mensagem: `🤖 *SÍNTESE COPILOTO IA — DATAELYTICS ELIS*\n\n${cleanText.trim()}`,
                  plantaNome: plantaLabel || planta,
                  dataRef: date,
                  tipo: 'atrasado',
                })
              }
              className="py-2.5 px-3 text-[11px] font-bold rounded-xl transition-all hover:scale-[1.01] flex justify-center items-center gap-1.5"
              style={{
                background: 'rgba(0, 155, 152, 0.16)',
                color: 'var(--color-elis-teal)',
                border: '1px solid rgba(0, 155, 152, 0.35)',
              }}
            >
              <span>📣</span> {t('notif.notifyMgmtBtn')}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {isOpen && (
        <div
          className="ai-chat-window fixed inset-x-2.5 bottom-4 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[430px] z-[70] flex flex-col overflow-hidden"
          style={{
            height: 'min(620px, calc(100dvh - 76px))',
            maxHeight: 'calc(100vh - 76px)',
            background: 'var(--color-surface-1)',
            border: '1px solid rgba(0, 155, 152, 0.28)',
            boxShadow: '0 15px 50px rgba(0, 0, 0, 0.45), 0 0 20px rgba(0, 155, 152, 0.12)',
            borderRadius: '16px',
            animation: 'slide-in-from-bottom 0.22s ease-out',
          }}
        >
          {/* Header */}
          <div
            className="ai-chat-header flex justify-between items-center px-3.5 sm:px-5 py-3 border-b shrink-0 gap-2"
            style={{
              background: 'linear-gradient(90deg, var(--color-surface-2), var(--color-surface-1))',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold flex items-center gap-1.5 sm:gap-2 flex-wrap" style={{ color: 'var(--color-elis-teal-light)' }}>
                🤖 {t('ai.title')}
                <span
                  className="text-[9px] px-2 py-0.5 rounded-full font-bold"
                  style={{ background: 'rgba(0,155,152,0.16)', color: 'var(--color-elis-teal-light)' }}
                >
                  ⚡ {t('ai.canonical')}
                </span>
              </h2>
              <p className="text-[10px] mt-0.5 truncate" style={{ color: 'var(--color-text-muted)' }}>
                {date || t('common.today')} • {plantaLabel || planta || ''} • {t('ai.synced')}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => loadInitialAnalysis(true)}
                disabled={loading}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-xs transition-colors hover:bg-white/10"
                style={{ color: 'var(--color-text-muted)' }}
                title={t('ai.refresh')}
              >
                ↻
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors hover:bg-red-500/10 hover:text-red-400"
                style={{ color: 'var(--color-text-muted)' }}
                aria-label={t('ai.close')}
              >
                ✕
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-4 min-h-0">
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
                    ? t('ai.you')
                    : msg.role === 'system'
                    ? `📊 ${t('ai.diagnosis')}`
                    : `🤖 ${t('ai.assistant')}`}
                </span>

                <div
                  className={`max-w-[94%] ${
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
                  🤖 {t('ai.assistant')}
                </span>
                <div
                  className="flex items-center gap-2 p-3.5 rounded-2xl rounded-tl-sm w-2/3 shadow-md"
                  style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
                >
                  <div className="w-2 h-2 bg-[#00C9C5] rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <div className="w-2 h-2 bg-[#00C9C5] rounded-full animate-bounce" style={{ animationDelay: '120ms' }} />
                  <div className="w-2 h-2 bg-[#00C9C5] rounded-full animate-bounce" style={{ animationDelay: '240ms' }} />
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
                type="button"
                disabled={loading}
                onClick={() => askQuestion(t(item.prompt))}
                className="whitespace-nowrap px-3 py-1.5 rounded-full text-[10px] font-semibold transition-all hover:scale-105 disabled:opacity-50"
                style={{
                  background: 'var(--color-surface-2)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--color-text-primary)',
                }}
              >
                {t(item.label)}
              </button>
            ))}
          </div>

          {/* Input Footer */}
          <div className="ai-chat-footer px-3.5 sm:px-4 pb-3 pt-2 shrink-0" style={{ background: 'var(--color-surface-1)' }}>
            <form onSubmit={handleSend} className="relative">
              <input
                type="text"
                value={inputValue}
                onChange={e => setInputValue(e.target.value)}
                placeholder={t('ai.askPlaceholder')}
                className="ai-chat-input w-full text-xs sm:text-sm rounded-full pl-4 pr-11 py-2.5 focus:outline-none transition-colors"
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
