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

export interface ComposerPreset extends Partial<DisparoPayload> {
  destinatarioGrupo?: string
  plantaNome?: string
  dataRef?: string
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
  openComposer: (preset?: ComposerPreset) => void
  sending: boolean
}

const OmnichannelContext = createContext<OmnichannelContextType>({
  dispatchAlert: async () => {},
  broadcastDelays: async () => {},
  openComposer: () => {},
  sending: false,
})

export function useOmnichannel() {
  return useContext(OmnichannelContext)
}

const CANAL_LABELS: Record<string, string> = {
  central_alertas_datalytics: '🔔 Central Auditável Dataelytics',
  microsoft_teams: '🟣 Microsoft Teams Webhook',
  whatsapp_webhook: '🟢 WhatsApp Cloud Business',
  whatsapp_bridge: '📱 Ponte WhatsApp Direta',
  'motor_agêntico_ia': '🤖 Motor Agêntico IA',
}

const RECIPIENT_GROUPS = [
  { id: 'diretoria', label: '👔 Diretoria Regional CNN', tag: 'Diretoria Regional CNN' },
  { id: 'gerencia', label: '🏭 Gerência Industrial de Planta', tag: 'Gerência de Planta' },
  { id: 'expedicao', label: '🚚 Supervisão de Expedição & Frota', tag: 'Supervisão de Expedição' },
  { id: 'sla', label: '🏥 Gestão de Contratos & SLA', tag: 'Gestão de Contratos SLA' },
]

const SEVERITY_OPTIONS: {
  id: 'atrasado' | 'proximo_limite' | 'concluido'
  label: string
  badge: string
  color: string
}[] = [
  { id: 'atrasado', label: '🔴 Crítico / Risco SLA', badge: 'URGENTE', color: 'var(--color-status-danger)' },
  { id: 'proximo_limite', label: '🟡 Atenção / Preventivo', badge: 'ATENÇÃO', color: 'var(--color-status-warning)' },
  { id: 'concluido', label: '🟢 Informativo Executivo', badge: 'BOLETIM', color: 'var(--color-status-ok)' },
]

function formatWhatsAppPreview(raw: string): React.ReactNode[] {
  return raw.split('\n').map((line, idx) => {
    const parts = line.split(/(\*[^*]+\*|_[^_]+_|`[^`]+`)/g)
    return (
      <React.Fragment key={idx}>
        {parts.map((part, pIdx) => {
          if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
            return <strong key={pIdx} className="font-bold">{part.slice(1, -1)}</strong>
          }
          if (part.startsWith('_') && part.endsWith('_') && part.length > 2) {
            return <em key={pIdx} className="italic opacity-85">{part.slice(1, -1)}</em>
          }
          if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
            return (
              <code key={pIdx} className="px-1 py-0.5 rounded text-[11px] font-mono bg-black/15">
                {part.slice(1, -1)}
              </code>
            )
          }
          return <span key={pIdx}>{part}</span>
        })}
        {idx < raw.split('\n').length - 1 && <br />}
      </React.Fragment>
    )
  })
}

export function OmnichannelProvider({ children }: { children: React.ReactNode }) {
  const [receipt, setReceipt] = useState<DisparoReceipt | null>(null)
  const [composerOpen, setComposerOpen] = useState(false)
  const [composerGroup, setComposerGroup] = useState(RECIPIENT_GROUPS[0].id)
  const [composerTipo, setComposerTipo] = useState<'atrasado' | 'proximo_limite' | 'concluido'>('atrasado')
  const [composerTitulo, setComposerTitulo] = useState('')
  const [composerCliente, setComposerCliente] = useState('')
  const [composerExpedicaoId, setComposerExpedicaoId] = useState<string | undefined>(undefined)
  const [composerMediaUrl, setComposerMediaUrl] = useState<string | undefined>(undefined)
  const [composerMensagem, setComposerMensagem] = useState('')
  const [composerPhone, setComposerPhone] = useState('')

  const [sending, setSending] = useState(false)
  const [customPhone, setCustomPhone] = useState('')
  const [imgError, setImgError] = useState(false)
  const toast = useToast()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (receipt) setReceipt(null)
        else if (composerOpen) setComposerOpen(false)
      }
    }
    if (receipt || composerOpen) {
      document.addEventListener('keydown', onKey)
      return () => document.removeEventListener('keydown', onKey)
    }
  }, [receipt, composerOpen])

  const openComposer = useCallback((preset?: ComposerPreset) => {
    const grp = RECIPIENT_GROUPS.find(g => g.id === preset?.destinatarioGrupo) || RECIPIENT_GROUPS[0]
    setComposerGroup(grp.id)
    const tipoInit =
      preset?.tipo === 'concluido' || preset?.tipo === 'proximo_limite' || preset?.tipo === 'atrasado'
        ? preset.tipo
        : 'atrasado'
    setComposerTipo(tipoInit)
    const plantaLabel = preset?.plantaNome || 'Planta Regional CNN'
    const dataLabel = preset?.dataRef || new Date().toLocaleDateString('pt-BR')
    setComposerTitulo(preset?.titulo || `Comunicado Executivo — ${plantaLabel}`)
    setComposerCliente(preset?.cliente || grp.tag)
    setComposerExpedicaoId(preset?.expedicao_id)
    setComposerMediaUrl(preset?.media_url)
    setComposerPhone(preset?.destinatario || '')
    setComposerMensagem(
      preset?.mensagem ||
        `📣 *COMUNICADO À GESTÃO — DATAELYTICS ELIS*\n` +
          `📍 *Unidade:* ${plantaLabel} • *Ref.:* ${dataLabel}\n` +
          `👔 *Destinatário:* ${grp.tag}\n\n` +
          `• Solicitação de acompanhamento prioritário dos indicadores de eficiência e janelas críticas de expedição na doca.\n\n` +
          `_Protocolo auditado na Central Omnichannel Dataelytics_`
    )
    setComposerOpen(true)
  }, [])

  const dispatchAlert = useCallback(
    async (payload: DisparoPayload) => {
      setSending(true)
      setImgError(false)
      try {
        const res = await apiFetch<{ data: DisparoReceipt }>('/expedicao/notificar', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
        if (payload.destinatario) {
          setCustomPhone(payload.destinatario)
        }
        setComposerOpen(false)
        triggerGlobalRefresh()
        window.dispatchEvent(new CustomEvent('alerts-updated'))
        setReceipt(res.data)
        toast.success(
          `Notificação Auditada (${res.data.protocolo})`,
          'Comunicado registrado na Central e pronto para envio multicanal.'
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
      window.dispatchEvent(new CustomEvent('alerts-updated'))
      setReceipt(res.data)
      toast.success(
        `Contingência IA acionada (${res.data.protocolo})`,
        `${res.disparados} carga(s) atrasada(s) escalonada(s) para a gestão.`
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

  const buildWhatsappUrl = (msgText: string, phoneInput: string, fallbackUrl?: string) => {
    const digits = phoneInput.replace(/\D/g, '')
    const encoded = encodeURIComponent(msgText)
    if (digits.length >= 10) {
      const intl = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`
      return `https://wa.me/${intl}?text=${encoded}`
    }
    return fallbackUrl || `https://api.whatsapp.com/send?text=${encoded}`
  }

  const buildMailtoUrl = () => {
    if (!receipt) return '#'
    const subject = encodeURIComponent(`[Dataelytics Elis • ${receipt.protocolo}] ${receipt.titulo}`)
    const cleanBody = encodeURIComponent(
      `${receipt.mensagem.replace(/\*/g, '').replace(/_/g, '')}\n\n---\nProtocolo Auditado: ${receipt.protocolo}\nData/Hora: ${receipt.timestamp} BRT\nResponsável: ${receipt.operador}`
    )
    return `mailto:?subject=${subject}&body=${cleanBody}`
  }

  const handleSubmitComposer = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!composerMensagem.trim() || sending) return
    const selectedGroup = RECIPIENT_GROUPS.find(g => g.id === composerGroup) || RECIPIENT_GROUPS[0]
    await dispatchAlert({
      titulo: composerTitulo.trim() || `Escalonamento — ${selectedGroup.tag}`,
      mensagem: composerMensagem.trim(),
      cliente: composerCliente.trim() || selectedGroup.tag,
      expedicao_id: composerExpedicaoId,
      tipo: composerTipo,
      media_url: composerMediaUrl,
      destinatario: composerPhone.trim() || undefined,
    })
  }

  return (
    <OmnichannelContext.Provider value={{ dispatchAlert, broadcastDelays, openComposer, sending }}>
      {children}

      {/* ─── 1. Executive Notification Studio (Composer) ─── */}
      {composerOpen && (
        <div
          className="kpi-modal-overlay"
          style={{ zIndex: 175 }}
          onClick={() => setComposerOpen(false)}
        >
          <div
            className="kpi-modal-container"
            style={{ maxWidth: '640px' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="kpi-modal-header">
              <h3>
                <span>📣</span>
                Estúdio Executivo — Notificar Gestão
              </h3>
              <button className="modal-close-btn" onClick={() => setComposerOpen(false)} aria-label="Fechar">
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitComposer} className="kpi-modal-body space-y-4">
              {/* Recipient Group Chips */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: 'var(--color-text-muted)' }}>
                  1. Destinatário do Escalonamento
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {RECIPIENT_GROUPS.map(grp => {
                    const active = composerGroup === grp.id
                    return (
                      <button
                        key={grp.id}
                        type="button"
                        onClick={() => {
                          setComposerGroup(grp.id)
                          setComposerCliente(grp.tag)
                        }}
                        className="px-3 py-2 rounded-xl text-xs font-bold text-left transition-all flex items-center justify-between"
                        style={{
                          background: active ? 'rgba(0, 155, 152, 0.16)' : 'var(--color-surface-2)',
                          border: `1px solid ${active ? 'var(--color-elis-teal)' : 'var(--border-subtle)'}`,
                          color: active ? 'var(--color-elis-teal)' : 'var(--color-text-secondary)',
                        }}
                      >
                        <span className="truncate">{grp.label}</span>
                        {active && <span>✓</span>}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Severity Selector */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: 'var(--color-text-muted)' }}>
                  2. Nível de Prioridade Operacional
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {SEVERITY_OPTIONS.map(opt => {
                    const active = composerTipo === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setComposerTipo(opt.id)}
                        className="px-2.5 py-2 rounded-xl text-[11px] font-bold text-center transition-all"
                        style={{
                          background: active ? 'var(--color-surface-3)' : 'var(--color-surface-2)',
                          border: `1.5px solid ${active ? opt.color : 'var(--border-subtle)'}`,
                          color: active ? opt.color : 'var(--color-text-secondary)',
                        }}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Subject & Optional Direct WhatsApp */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--color-text-muted)' }}>
                    Assunto Auditado
                  </label>
                  <input
                    type="text"
                    value={composerTitulo}
                    onChange={e => setComposerTitulo(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-xs outline-none font-semibold"
                    style={{
                      background: 'var(--color-surface-2)',
                      color: 'var(--color-text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--color-text-muted)' }}>
                    WhatsApp Direto (opcional • DDD + Nº)
                  </label>
                  <input
                    type="tel"
                    value={composerPhone}
                    onChange={e => setComposerPhone(e.target.value)}
                    placeholder="Ex: 91 99999-0000"
                    className="w-full px-3 py-2 rounded-xl text-xs outline-none font-mono"
                    style={{
                      background: 'var(--color-surface-2)',
                      color: 'var(--color-text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  />
                </div>
              </div>

              {/* Editable Briefing + Live WhatsApp Bubble Preview */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--color-text-muted)' }}>
                    3. Mensagem Executiva (editável)
                  </label>
                  <textarea
                    rows={6}
                    value={composerMensagem}
                    onChange={e => setComposerMensagem(e.target.value)}
                    className="w-full p-3 rounded-xl text-xs font-mono leading-relaxed outline-none resize-y"
                    style={{
                      background: 'var(--color-surface-2)',
                      color: 'var(--color-text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                    required
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--color-text-muted)' }}>
                    Prévia Ao Vivo (WhatsApp / Teams)
                  </label>
                  <div
                    className="p-3 rounded-xl h-[152px] overflow-y-auto flex flex-col justify-between"
                    style={{
                      background: 'linear-gradient(145deg, rgba(7, 94, 84, 0.20), rgba(18, 140, 126, 0.08))',
                      border: '1px solid rgba(37, 211, 102, 0.28)',
                    }}
                  >
                    <div
                      className="rounded-xl rounded-tl-sm p-2.5 text-[11px] leading-relaxed shadow-sm"
                      style={{ background: 'var(--color-surface-1)', color: 'var(--color-text-primary)' }}
                    >
                      {formatWhatsAppPreview(composerMensagem)}
                      <div className="flex items-center justify-end gap-1 mt-1.5 text-[9px] opacity-70 font-mono">
                        <span>{new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                        <span style={{ color: '#38bdf8' }}>✓✓</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
                  🔒 Gera protocolo oficial em <code className="font-mono">alertas_log</code> + canais externos
                </span>
                <div className="flex flex-col-reverse sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() => setComposerOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold"
                    style={{
                      background: 'var(--color-surface-2)',
                      color: 'var(--color-text-secondary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={sending || !composerMensagem.trim()}
                    className="px-5 py-2.5 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-2 shadow-lg transition-transform hover:scale-[1.02] disabled:opacity-50"
                    style={{ background: 'linear-gradient(135deg, #009B98, #059669)' }}
                  >
                    <span>🚀</span>
                    {sending ? 'Registrando & Disparando...' : 'Disparar Notificação Auditada'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── 2. Executive Omnichannel Receipt & Live Dispatch Modal ─── */}
      {receipt && (
        <div
          className="kpi-modal-overlay"
          style={{ zIndex: 180 }}
          onClick={() => setReceipt(null)}
        >
          <div
            className="kpi-modal-container"
            style={{ maxWidth: '620px' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="kpi-modal-header">
              <h3>
                <span>📲</span>
                Comprovante Executivo Omnichannel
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
                  background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.14), rgba(0, 155, 152, 0.08))',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                }}
              >
                <div>
                  <p className="text-xs font-bold flex items-center gap-1.5" style={{ color: 'var(--color-status-ok)' }}>
                    <span>✅</span> Notificação Auditada & Entregue à Central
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
                  Ecossistema Acionado
                </p>
                <div className="flex flex-wrap gap-1.5">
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

              {/* Realistic WhatsApp Business Preview Card */}
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: 'var(--color-text-muted)' }}>
                  Cartão Recebido pela Gestão ({receipt.titulo})
                </p>
                <div
                  className="p-3.5 rounded-2xl"
                  style={{
                    background: 'linear-gradient(145deg, rgba(7, 94, 84, 0.20), rgba(18, 140, 126, 0.08))',
                    border: '1px solid rgba(37, 211, 102, 0.28)',
                  }}
                >
                  <div
                    className="p-3.5 rounded-xl rounded-tl-sm text-xs leading-relaxed max-h-52 overflow-y-auto shadow-md"
                    style={{
                      background: 'var(--color-surface-1)',
                      color: 'var(--color-text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    {formatWhatsAppPreview(receipt.mensagem)}
                    <div className="flex items-center justify-between mt-2 pt-1.5 border-t text-[10px] font-mono opacity-75" style={{ borderColor: 'var(--border-subtle)' }}>
                      <span>Dataelytics Elis Official Bot</span>
                      <span className="flex items-center gap-1">
                        {receipt.timestamp.slice(-8, -3)} <strong style={{ color: '#38bdf8' }}>✓✓</strong>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Optional Attached Chart */}
              {receipt.media_url && !imgError && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: 'var(--color-text-muted)' }}>
                    Gráfico Executivo Anexado
                  </p>
                  <div
                    className="rounded-xl p-3 flex justify-center"
                    style={{ background: '#ffffff', border: '1px solid var(--border-subtle)' }}
                  >
                    <img
                      src={receipt.media_url}
                      alt="Gráfico Executivo de SLA"
                      className="max-h-36 object-contain"
                      onError={() => setImgError(true)}
                    />
                  </div>
                </div>
              )}

              {/* Direct Live Multi-Channel Actions */}
              <div
                className="p-3.5 rounded-xl space-y-2.5"
                style={{ background: 'var(--color-surface-3)', border: '1px solid var(--border-subtle)' }}
              >
                <label className="block text-[11px] font-semibold" style={{ color: 'var(--color-text-secondary)' }}>
                  📱 Envio Direto ao Vivo no Celular do Gestor/Diretor (DDD + Número opcional):
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="tel"
                    value={customPhone}
                    onChange={e => setCustomPhone(e.target.value)}
                    placeholder="Ex: 91 99999-0000 (vazio = escolher contato)"
                    className="flex-1 px-3 py-2 rounded-lg text-xs outline-none font-mono"
                    style={{
                      background: 'var(--color-surface-1)',
                      color: 'var(--color-text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  />
                  <a
                    href={buildWhatsappUrl(receipt.mensagem, customPhone, receipt.whatsapp_deeplink)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 rounded-lg text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-transform hover:scale-105 no-underline shrink-0 shadow-md"
                    style={{ background: '#25D366' }}
                  >
                    <span>📤</span> Enviar WhatsApp
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap justify-end gap-2 pt-1">
                <a
                  href={buildMailtoUrl()}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 no-underline"
                  style={{
                    background: 'var(--color-surface-3)',
                    color: 'var(--color-text-primary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  📧 E-mail Executivo
                </a>
                <button
                  type="button"
                  onClick={() => {
                    const teamsCard = `[${receipt.protocolo}] ${receipt.titulo}\n\n${receipt.mensagem}`
                    navigator.clipboard?.writeText(teamsCard)
                    toast.info('Pronto para Microsoft Teams', 'Comunicado formatado copiado para colar no canal da gestão.')
                  }}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
                  style={{
                    background: 'rgba(99, 102, 241, 0.14)',
                    color: '#818cf8',
                    border: '1px solid rgba(99, 102, 241, 0.30)',
                  }}
                >
                  🟣 Copiar p/ Teams
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(receipt.mensagem)
                    toast.info('Texto copiado', 'Comunicado copiado para a área de transferência.')
                  }}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold"
                  style={{
                    background: 'var(--color-surface-3)',
                    color: 'var(--color-text-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  📋 Copiar
                </button>
                <button
                  type="button"
                  onClick={() => setReceipt(null)}
                  className="px-5 py-2 rounded-lg text-xs font-bold text-white"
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
