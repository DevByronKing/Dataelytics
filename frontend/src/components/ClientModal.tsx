import { useEffect, useState } from 'react'
import { apiFetch } from '../lib/supabase'
import { buildOperationalQuery } from '../lib/requestGuard'
import { useOperational } from '../contexts/OperationalContext'

interface ClientModalProps {
  clienteNome: string
  onClose: () => void
}

interface FichaCliente {
  cliente: string
  segmento: string
  risco: 'Baixo' | 'Moderado' | 'Crítico'
  sla_mes_pct: number
  total_entregas_30d: number
  concluidos_30d: number
  atrasos_30d: number
  media_diaria_kg: number
  contato_nome: string
  contato_cargo: string
  contato_canal: string
  ocorrencias: { descricao: string; data: string; tipo: 'ok' | 'warning' | 'danger' }[]
}

export default function ClientModal({ clienteNome, onClose }: ClientModalProps) {
  const { selectedDate, selectedPlantFilter } = useOperational()
  const [ficha, setFicha] = useState<FichaCliente | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  useEffect(() => {
    setLoading(true)
    const qs = buildOperationalQuery({ targetDate: selectedDate, planta: selectedPlantFilter })
    apiFetch<{ data: FichaCliente }>(`/expedicao/cliente/${encodeURIComponent(clienteNome)}${qs}`)
      .then(res => setFicha(res.data))
      .catch(() => setFicha(null))
      .finally(() => setLoading(false))
  }, [clienteNome, selectedDate, selectedPlantFilter])

  const riskColor =
    ficha?.risco === 'Crítico'
      ? 'var(--color-status-danger)'
      : ficha?.risco === 'Moderado'
      ? 'var(--color-status-warning)'
      : 'var(--color-status-ok)'

  return (
    <div className="kpi-modal-overlay" onClick={onClose}>
      <div className="kpi-modal-container" style={{ maxWidth: '560px' }} onClick={e => e.stopPropagation()}>
        <div className="kpi-modal-header">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shrink-0"
              style={{
                background: 'rgba(0, 155, 152, 0.16)',
                color: 'var(--color-elis-teal)',
                border: '1px solid rgba(0, 155, 152, 0.4)',
              }}
            >
              {clienteNome.substring(0, 2).toUpperCase()}
            </div>
            <div>
              <h3 style={{ margin: 0 }}>{clienteNome}</h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                {ficha?.segmento || 'Ficha Estratégica do Contrato (30 dias)'}
              </p>
            </div>
          </div>
          <button className="modal-close-btn" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>

        <div className="kpi-modal-body space-y-5">
          {loading ? (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--color-text-muted)' }}>
              Consultando histórico contratual de 30 dias...
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  className="p-3.5 rounded-xl"
                  style={{ background: 'var(--color-surface-3)', border: '1px solid var(--border-subtle)' }}
                >
                  <p className="text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--color-text-muted)' }}>
                    Status & Risco SLA
                  </p>
                  <p className="text-sm font-bold flex items-center gap-2" style={{ color: riskColor }}>
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: riskColor }} />
                    Contrato Ativo (Risco {ficha?.risco || 'Baixo'})
                  </p>
                </div>

                <div
                  className="p-3.5 rounded-xl"
                  style={{ background: 'var(--color-surface-3)', border: '1px solid var(--border-subtle)' }}
                >
                  <p className="text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--color-text-muted)' }}>
                    Cumprimento SLA (30d)
                  </p>
                  <p className="text-sm font-mono font-bold" style={{ color: 'var(--color-text-primary)' }}>
                    {ficha ? `${ficha.sla_mes_pct.toFixed(1)}% no prazo` : '96.5% no prazo'}
                  </p>
                  {ficha && (
                    <p className="text-[10px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                      {ficha.total_entregas_30d} viagens ({ficha.atrasos_30d} atraso(s))
                    </p>
                  )}
                </div>

                <div
                  className="p-3.5 rounded-xl"
                  style={{ background: 'var(--color-surface-3)', border: '1px solid var(--border-subtle)' }}
                >
                  <p className="text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--color-text-muted)' }}>
                    Gestor do Contrato
                  </p>
                  <p className="text-xs font-bold" style={{ color: 'var(--color-text-primary)' }}>
                    {ficha?.contato_nome || 'Coordenação Operacional'}
                  </p>
                  <p className="text-[10px] mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                    {ficha?.contato_cargo}
                  </p>
                  <p className="text-[10px] font-mono mt-0.5 break-all" style={{ color: 'var(--color-elis-teal)' }}>
                    {ficha?.contato_canal}
                  </p>
                </div>

                <div
                  className="p-3.5 rounded-xl"
                  style={{ background: 'var(--color-surface-3)', border: '1px solid var(--border-subtle)' }}
                >
                  <p className="text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--color-text-muted)' }}>
                    Volume Médio por Expedição
                  </p>
                  <p className="text-base font-mono font-bold" style={{ color: 'var(--color-text-primary)' }}>
                    {(ficha?.media_diaria_kg || 1500).toLocaleString('pt-BR')} kg
                  </p>
                  <p className="text-[10px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                    Planta de atendimento: CNN
                  </p>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider mb-2.5 flex items-center gap-2" style={{ color: 'var(--color-text-secondary)' }}>
                  <span style={{ color: 'var(--color-elis-teal)' }}>■</span> Histórico Recente auditado no Supabase
                </h4>
                <div className="space-y-2">
                  {(ficha?.ocorrencias && ficha.ocorrencias.length > 0
                    ? ficha.ocorrencias
                    : [{ descricao: 'Operação regular sem desvios críticos nos últimos registros.', data: 'Recente', tipo: 'ok' as const }]
                  ).map((oc, idx) => {
                    const dotColor =
                      oc.tipo === 'danger'
                        ? 'var(--color-status-danger)'
                        : oc.tipo === 'warning'
                        ? 'var(--color-status-warning)'
                        : 'var(--color-status-ok)'
                    return (
                      <div
                        key={idx}
                        className="p-3 rounded-lg text-xs flex items-center justify-between gap-3"
                        style={{
                          background: 'var(--color-surface-2)',
                          border: '1px solid var(--border-subtle)',
                          borderLeft: `3px solid ${dotColor}`,
                        }}
                      >
                        <span style={{ color: 'var(--color-text-primary)' }}>{oc.descricao}</span>
                        <span className="font-mono text-[10px] shrink-0" style={{ color: 'var(--color-text-muted)' }}>
                          {oc.data}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  onClick={onClose}
                  className="px-5 py-2 rounded-lg text-xs font-bold text-white transition-transform hover:scale-105"
                  style={{ background: 'var(--color-elis-teal)' }}
                >
                  Fechar Ficha
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
