import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { apiFetch, triggerGlobalRefresh } from '../lib/supabase'
import { buildOperationalQuery } from '../lib/requestGuard'
import { useToast } from '../contexts/ToastContext'

export interface DisparoPayload {
  titulo: string
  mensagem: string
  cliente?: string
  expedicao_id?: string
  tipo?: 'proximo_limite' | 'atrasado' | 'nao_expedido' | 'concluido'
  media_url?: string
  destinatario?: string
}

export interface DisparoReceipt {
  protocolo: string
  timestamp: string
  operador: string
  titulo: string
  cliente?: string | null
  mensagem: string
  media_url?: string | null
  canais_acionados: string[]
  whatsapp_deeplink: string
}

interface OmnichannelContextType {
  dispatchAlert: (payload: DisparoPayload) => Promise<void>
  broadcastDelays: (date?: string, planta?: string) => Promise<void>
  sending: boolean
}

const OmnichannelContext = createContext<OmnichannelContextType>({
  dispatchAlert: async () => {},
  broadcastDelays: async () => {},
  sending: false,
})

export function useOmnichannel() {
  return useContext(OmnichannelContext)
}

const CANAL_LABELS: Record<string, string> = {
  central_alertas_datalytics: '🔔 Central Auditável Dataelytics',
  microsoft_teams: '🟣 Microsoft Teams Webhook',
  whatsapp_webhook: '🟢 WhatsApp Cloud Webhook',
  whatsapp_bridge: '📱 Ponte WhatsApp Direta',
  'motor_agêntico_ia': '🤖 Motor Agêntico IA',
}

export function OmnichannelProvider({ children }: { children: React.ReactNode }) {
  const [receipt, setReceipt] = useState<DisparoReceipt | null>(null)
  const [sending, setSending] = useState(false)
  const [customPhone, setCustomPhone] = useState('')
  const [imgError, setImgError] = useState(false)
  const toast = useToast()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReceipt(null)
    }
    if (receipt) {
      document.addEventListener('keydown', onKey)
      return () => document.removeEventListener('keydown', onKey)
    }
  }, [receipt])

  const dispatchAlert = useCallback(
    async (payload: DisparoPayload) => {
      setSending(true)
      setImgError(false)
      try {
        const res = await apiFetch<{ data: DisparoReceipt }>('/expedicao/notificar', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
        triggerGlobalRefresh()
        setReceipt(res.data)
        toast.success(
          `Alerta registrado (${res.data.protocolo})`,
          'Notificação auditada na Central e pronta para envio omnichannel.'
        )
      } catch (e) {
        toast.error(
          'Não foi possível registrar o disparo',
          e instanceof Error ? e.message : 'Verifique sua sessão de operador.'
        )
      } finally {
        setSending(false)
      }
    },
    [toast]
  )

  const broadcastDelays = useCallback(async (date?: string, planta?: string) => {
    setSending(true)
    setImgError(false)
    try {
      const qs = buildOperationalQuery({ targetDate: date, planta })
      const res = await apiFetch<{ data: DisparoReceipt; disparados: number }>(
        `/expedicao/broadcast-atrasos${qs}`,
        { method: 'POST' }
      )
      triggerGlobalRefresh()
      setReceipt(res.data)
      toast.success(
        `Contingência IA acionada (${res.data.protocolo})`,
        `${res.disparados} carga(s) atrasada(s) notificadas na Central de Alertas.`
      )
    } catch (e) {
      toast.error(
        'Falha ao acionar contingência IA',
        e instanceof Error ? e.message : 'Tente novamente.'
      )
    } finally {
      setSending(false)
    }
  }, [toast])

  const buildWhatsappUrl = () => {
    if (!receipt) return '#'
    const digits = customPhone.replace(/\D/g, '')
    const encoded = encodeURIComponent(receipt.mensagem)
    if (digits.length >= 10) {
      const intl = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`
      return `https://wa.me/${intl}?text=${encoded}`
    }
    return receipt.whatsapp_deeplink || `https://api.whatsapp.com/send?text=${encoded}`
  }

  return (
    <OmnichannelContext.Provider value={{ dispatchAlert, broadcastDelays, sending }}>
      {children}

      {receipt && (
        <div
          className="kpi-modal-overlay"
          style={{ zIndex: 180 }}
          onClick={() => setReceipt(null)}
        >
          <div
            className="kpi-modal-container"
            style={{ maxWidth: '580px' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="kpi-modal-header">
              <h3>
                <span>📲</span>
                Comprovante de Disparo Omnichannel
              </h3>
              <button className="modal-close-btn" onClick={() => setReceipt(null)} aria-label="Fechar">
                ✕
              </button>
            </div>

            <div className="kpi-modal-body space-y-4">
              {/* Audit Badge Strip */}
              <div
                className="p-3.5 rounded-xl flex flex-wrap items-center justify-between gap-2"
                style={{
                  background: 'rgba(16, 185, 129, 0.10)',
                  border: '1px solid rgba(16, 185, 129, 0.28)',
                }}
              >
                <div>
                  <p className="text-xs font-bold" style={{ color: 'var(--color-status-ok)' }}>
                    ✅ Disparo Processado & Auditado no Banco
                  </p>
                  <p className="text-[11px] font-mono mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                    Protocolo: <strong>{receipt.protocolo}</strong> • {receipt.timestamp} BRT
                  </p>
                </div>
                <span
                  className="text-[10px] font-mono px-2.5 py-1 rounded-full font-bold"
                  style={{ background: 'var(--color-surface-2)', color: 'var(--color-elis-teal)' }}
                >
                  {receipt.operador}
                </span>
              </div>

              {/* Triggered Channels */}
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider mb-2" style={{ color: 'var(--color-text-muted)' }}>
                  Canais Acionados Automaticamente
                </p>
                <div className="flex flex-wrap gap-2">
                  {receipt.canais_acionados.map(ch => (
                    <span
                      key={ch}
                      className="text-[11px] font-semibold px-2.5 py-1 rounded-lg"
                      style={{
                        background: 'var(--color-surface-3)',
                        color: 'var(--color-text-primary)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      {CANAL_LABELS[ch] || ch}
                    </span>
                  ))}
                </div>
              </div>

              {/* Message Preview */}
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: 'var(--color-text-muted)' }}>
                  Mensagem Formatada ({receipt.titulo})
                </p>
                <div
                  className="p-3.5 rounded-xl text-xs whitespace-pre-line font-mono leading-relaxed max-h-48 overflow-y-auto"
                  style={{
                    background: 'var(--color-surface-2)',
                    color: 'var(--color-text-primary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {receipt.mensagem}
                </div>
              </div>

              {/* Optional Attached Chart */}
              {receipt.media_url && !imgError && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: 'var(--color-text-muted)' }}>
                    Gráfico Executivo Anexado ao Alerta
                  </p>
                  <div
                    className="rounded-xl p-3 flex justify-center"
                    style={{ background: '#ffffff', border: '1px solid var(--border-subtle)' }}
                  >
                    <img
                      src={receipt.media_url}
                      alt="Gráfico de SLA / OEE"
                      className="max-h-40 object-contain"
                      onError={() => setImgError(true)}
                    />
                  </div>
                </div>
              )}

              {/* Optional Live Demo Phone Input */}
              <div
                className="p-3.5 rounded-xl space-y-2"
                style={{ background: 'var(--color-surface-3)', border: '1px solid var(--border-subtle)' }}
              >
                <label className="block text-[11px] font-semibold" style={{ color: 'var(--color-text-secondary)' }}>
                  📱 Encaminhar no WhatsApp (opcional — digite DDD + Número para envio direto ao vivo):
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="tel"
                    value={customPhone}
                    onChange={e => setCustomPhone(e.target.value)}
                    placeholder="Ex: 11 99999-0000 (ou deixe vazio p/ escolher contato)"
                    className="flex-1 px-3 py-2 rounded-lg text-xs outline-none font-mono"
                    style={{
                      background: 'var(--color-surface-1)',
                      color: 'var(--color-text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  />
                  <a
                    href={buildWhatsappUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 rounded-lg text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-transform hover:scale-105 no-underline shrink-0"
                    style={{ background: '#25D366' }}
                  >
                    <span>📤</span> Abrir no WhatsApp
                  </a>
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-1">
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(receipt.mensagem)
                    toast.info('Texto copiado', 'Alerta copiado para a área de transferência.')
                  }}
                  className="px-4 py-2.5 sm:py-2 rounded-lg text-xs font-semibold"
                  style={{
                    background: 'var(--color-surface-3)',
                    color: 'var(--color-text-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  📋 Copiar Texto
                </button>
                <button
                  onClick={() => setReceipt(null)}
                  className="px-5 py-2.5 sm:py-2 rounded-lg text-xs font-bold text-white"
                  style={{ background: 'var(--color-elis-teal)' }}
                >
                  Concluir
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </OmnichannelContext.Provider>
  )
}
