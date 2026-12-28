import { useExpedicao, useProducao } from '../hooks/useData'
import { useState } from 'react'
import DatePicker from '../components/DatePicker'
import FilterBar, { FilterConfig } from '../components/FilterBar'
import KPIDetailModal from '../components/KPIDetailModal'
import type { ModalVariant } from '../components/KPIDetailModal'
import ClientModal from '../components/ClientModal'
import IngestionModal from '../components/IngestionModal'
import ConfirmConcluirModal, { type ConfirmConcluirTarget } from '../components/ConfirmConcluirModal'
import QRCodeModal from '../components/QRCodeModal'
import {
  OperationalDataQualityBanner,
  OperationalErrorAlert,
  OperationalSkeleton,
  OperationalSyncBanner,
} from '../components/OperationalLoader'
import { useOmnichannel } from '../components/NotificationPreviewModal'
import { useToast } from '../contexts/ToastContext'
import { useOperational } from '../contexts/OperationalContext'
import { exportToExcel } from '../lib/exportUtils'

const STATUS_CONFIG: Record<string, { label: string; dot: string; bg: string }> = {
  concluido: { label: 'Concluído', dot: 'done', bg: 'transparent' },
  no_prazo: { label: 'No Prazo', dot: 'ok', bg: 'transparent' },
  pendente: { label: 'Pendente', dot: 'ok', bg: 'transparent' },
  proximo: { label: 'Próximo', dot: 'warning', bg: 'rgba(245,158,11,0.05)' },
  atrasado: { label: 'Atrasado', dot: 'danger', bg: 'rgba(239,68,68,0.06)' },
}

const CONTRATOS_PADRAO = [
  'Hospital Sírio Libanês',
  "Rede D'Or São Luiz",
  'Hospital São Lucas',
  'Hospital das Clínicas',
  'Hospital Santa Maria',
  'Maternidade Central',
  'Indústria Farmacêutica Vida',
  'Hotel Executivo Faria Lima',
]

export default function Expedicao() {
  const { selectedDate, setSelectedDate, selectedPlant, selectedPlantFilter } = useOperational()
  const {
    expedicoes,
    stats,
    loading,
    refreshing,
    error,
    refetch,
    concluir,
    criarExpedicao,
  } = useExpedicao(selectedDate, selectedPlantFilter)
  const { resumo, porCliente, qualidadeDados } = useProducao(selectedDate, selectedPlantFilter)
  const [activeModal, setActiveModal] = useState<ModalVariant | null>(null)
  const [selectedClientForModal, setSelectedClientForModal] = useState<string | null>(null)
  const [showIngestion, setShowIngestion] = useState(false)
  const [openD1PopoverId, setOpenD1PopoverId] = useState<string | null>(null)
  const [confirmTarget, setConfirmTarget] = useState<ConfirmConcluirTarget | null>(null)
  const [qrModalExpId, setQrModalExpId] = useState<string | null>(null)

  // Modal Rota Avulsa Inteligente (persistida no banco)
  const [isModalRotaOpen, setIsModalRotaOpen] = useState(false)
  const [rotaCliente, setRotaCliente] = useState('')
  const [rotaPeso, setRotaPeso] = useState(480)
  const [rotaMotivo, setRotaMotivo] = useState('Complemento Regra 94% (D-1)')
  const [rotaHorario, setRotaHorario] = useState(() => {
    const dt = new Date(Date.now() + 35 * 60000)
    return dt.toTimeString().slice(0, 5)
  })
  const [savingRota, setSavingRota] = useState(false)

  const [statusFilter, setStatusFilter] = useState('todos')
  const [turnoFilter, setTurnoFilter] = useState('todos')

  const { dispatchAlert, sending } = useOmnichannel()
  const toast = useToast()

  const statusWeight: Record<string, number> = {
    atrasado: 1,
    proximo: 2,
    pendente: 3,
    no_prazo: 4,
    concluido: 5,
  }

  const filtered = [...expedicoes]
    .filter(a => statusFilter === 'todos' || a.status === statusFilter)
    .filter(a => {
      if (turnoFilter === 'todos') return true
      if (a.turno) return a.turno === turnoFilter
      const hour = parseInt((a.horario_planejado || '12:00').split(':')[0], 10)
      if (turnoFilter === 'manha') return hour >= 6 && hour < 12
      if (turnoFilter === 'tarde') return hour >= 12 && hour < 18
      return hour >= 18 || hour < 6
    })
    .sort((a, b) => {
      const weightA = statusWeight[a.status] || 99
      const weightB = statusWeight[b.status] || 99
      if (weightA !== weightB) return weightA - weightB
      return (a.horario_planejado || '').localeCompare(b.horario_planejado || '')
    })

  const filterConfigs: FilterConfig[] = [
    {
      key: 'status',
      label: 'Status',
      value: statusFilter,
      onChange: setStatusFilter,
      options: [
        { value: 'todos', label: 'Todos' },
        { value: 'concluido', label: 'Concluído' },
        { value: 'no_prazo', label: 'No Prazo' },
        { value: 'pendente', label: 'Pendente' },
        { value: 'proximo', label: 'Próximo' },
        { value: 'atrasado', label: 'Atrasado' },
      ],
    },
    {
      key: 'turno',
      label: 'Turno',
      value: turnoFilter,
      onChange: setTurnoFilter,
      options: [
        { value: 'todos', label: 'Todos' },
        { value: 'manha', label: 'Manhã' },
        { value: 'tarde', label: 'Tarde' },
        { value: 'noite', label: 'Noite' },
      ],
    },
  ]

  const atrasadosReais = expedicoes.filter(e => e.status === 'atrasado')
  const clientesDisponiveisRota = Array.from(
    new Set([...atrasadosReais.map(e => e.cliente), ...expedicoes.map(e => e.cliente), ...CONTRATOS_PADRAO])
  )

  const veiculoSugerido = rotaPeso <= 650 ? 'FROTA-15 (VUC Rápido • Cap. 800kg)' : 'FROTA-08 (Toco • Cap. 3.500kg)'
  const custoEstimadoRota = +(215 + rotaPeso * 0.16 + (rotaMotivo.includes('Cirúrgica') ? 65 : 0)).toFixed(2)

  const handleExecutarRotaAvulsa = async () => {
    if (!rotaCliente) return
    setSavingRota(true)
    try {
      const h = parseInt(rotaHorario.split(':')[0] || '12', 10)
      const turnoCalc: 'manha' | 'tarde' | 'noite' = h < 12 ? 'manha' : h < 18 ? 'tarde' : 'noite'
      await criarExpedicao({
        cliente: rotaCliente,
        horario_planejado: rotaHorario,
        peso_previsto_kg: rotaPeso,
        turno: turnoCalc,
        planta: selectedPlant.name,
        observacoes: `[ROTA_AVULSA] ${rotaMotivo} | Veículo: ${veiculoSugerido} | Custo Extra: R$ ${custoEstimadoRota.toFixed(2)}`,
      })
      toast.success(
        `Rota Avulsa programada para ${rotaCliente}`,
        `${rotaPeso} kg às ${rotaHorario} • Impacto financeiro contabilizado no Dashboard.`
      )
      setIsModalRotaOpen(false)
      setRotaCliente('')
    } catch (e) {
      toast.error('Erro ao criar Rota Avulsa', e instanceof Error ? e.message : 'Tente novamente.')
    } finally {
      setSavingRota(false)
    }
  }

  const handleConfirmConcluir = async (id: string, pesoConfirmado: number) => {
    const cliente = confirmTarget?.cliente || 'Contrato'
    try {
      await concluir(id, pesoConfirmado)
      setConfirmTarget(null)
      toast.success(
        `Carga de ${cliente} expedida!`,
        `${pesoConfirmado.toLocaleString('pt-BR')} kg sincronizados automaticamente no Dashboard e na Eficiência da Planta.`
      )
    } catch (e) {
      toast.error('Falha ao concluir expedição', e instanceof Error ? e.message : 'Verifique sua permissão.')
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6" style={{ animation: 'var(--animate-in)' }} id="expedicao-view">
      {/* Structured Mobile-Clean Header */}
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-bold m-0 leading-snug" style={{ color: 'var(--color-text-primary)' }}>
              Farol da Expedição
            </h1>
            <p className="text-[11px] sm:text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
              Unidade {selectedPlant.name} ({selectedPlant.uf}) • Janelas BRT, trava D-1 (94%) e despacho
            </p>
          </div>
          <div className="shrink-0">
            <DatePicker value={selectedDate} onChange={setSelectedDate} placeholder="Hoje" />
          </div>
        </div>

        {/* Clean Action Strip */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsModalRotaOpen(true)}
            className="col-span-2 sm:col-span-1 justify-center flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold text-white shadow-md transition-transform hover:scale-105"
            style={{ background: 'var(--color-elis-teal-dark)', boxShadow: '0 4px 14px rgba(0, 155, 152, 0.30)' }}
          >
            ➕ Rota Avulsa Inteligente
          </button>

          <button
            type="button"
            onClick={() => setQrModalExpId('')}
            className="justify-center px-3 py-2 rounded-lg text-xs font-bold transition-transform hover:scale-105 flex items-center gap-1.5 whitespace-nowrap"
            style={{
              background: 'rgba(0, 155, 152, 0.14)',
              color: 'var(--color-elis-teal)',
              border: '1px solid rgba(0, 155, 152, 0.35)',
            }}
          >
            📱 QR Motorista
          </button>

          <button
            type="button"
            onClick={() => setShowIngestion(true)}
            className="justify-center px-3 py-2 rounded-lg text-xs font-bold transition-transform hover:scale-105 flex items-center gap-1.5 whitespace-nowrap"
            style={{
              background: 'var(--color-surface-2)',
              color: 'var(--color-elis-teal)',
              border: '1px solid rgba(0, 155, 152, 0.25)',
            }}
          >
            📥 COALA / Excel
          </button>

          <button
            type="button"
            onClick={() => {
              exportToExcel(
                filtered.map(e => ({
                  Status: STATUS_CONFIG[e.status]?.label || e.status,
                  Cliente: e.cliente,
                  Turno: e.turno,
                  Horario_Planejado: e.horario_planejado?.slice(0, 5),
                  Horario_Real: e.horario_real?.slice(0, 5) || '',
                  Peso_Previsto_kg: e.peso_previsto_kg,
                  Peso_Expedido_kg: e.peso_expedido_kg,
                  Observacoes: e.observacoes || '',
                })),
                `expedicao_elis_${selectedDate || 'hoje'}.xlsx`,
                'Expedicao'
              )
              toast.info('Planilha exportada', 'Programação de expedição salva em .xlsx.')
            }}
            className="hidden sm:flex px-3 py-2 rounded-lg text-xs font-semibold transition-transform hover:scale-105 items-center whitespace-nowrap"
            style={{
              background: 'var(--color-surface-2)',
              color: 'var(--color-text-secondary)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            📊 Exportar .xlsx
          </button>
        </div>
      </div>

      <OperationalSyncBanner loading={loading} refreshing={refreshing} moduleName="o Farol da Expedição" />

      <OperationalErrorAlert error={error} onRetry={refetch} contextLabel="a expedição" />

      {loading ? (
        <OperationalSkeleton kpiCount={5} />
      ) : (
        <>
          <OperationalDataQualityBanner qualidade={qualidadeDados} />

          {/* Dynamic SLA Alert Banner */}
          {atrasadosReais.length > 0 && (
            <div
              className="rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              style={{
                background: 'rgba(239,68,68,0.1)',
                border: '1px solid rgba(239,68,68,0.25)',
              }}
            >
              <div className="flex items-start sm:items-center gap-3">
                <span className="text-xl sm:text-2xl shrink-0">⚠️</span>
                <div>
                  <p className="text-xs sm:text-sm font-bold" style={{ color: 'var(--color-status-danger)' }}>
                    {atrasadosReais.length} expedição(ões) fora da janela contratual!
                  </p>
                  <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                    Clientes impactados:{' '}
                    <strong>{atrasadosReais.slice(0, 3).map(e => e.cliente).join(', ')}</strong>
                    {atrasadosReais.length > 3 ? ` e +${atrasadosReais.length - 3}` : ''}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={sending}
                onClick={() => {
                  const top = atrasadosReais.slice(0, 4)
                  const chartConfig = JSON.stringify({
                    type: 'bar',
                    data: {
                      labels: top.map(e => e.cliente.slice(0, 18)),
                      datasets: [
                        {
                          label: 'Volume Retido (kg)',
                          data: top.map(e => e.peso_previsto_kg || 0),
                          backgroundColor: '#ef4444',
                        },
                      ],
                    },
                  })
                  const chartUrl = `https://quickchart.io/chart?w=600&h=300&c=${encodeURIComponent(chartConfig)}`

                  const lista = top
                    .map(e => `• *${e.cliente}* — janela ${e.horario_planejado?.slice(0, 5)} (${e.peso_previsto_kg} kg)`)
                    .join('\n')

                  const text =
                    `🚨 *ALERTA CRÍTICO DE SLA — DATALYTICS ELIS* 🚨\n\n` +
                    `Detectamos *${atrasadosReais.length} carga(s)* com janela vencida na unidade ${selectedPlant.name} (${selectedPlant.uf}):\n\n` +
                    `${lista}\n\n` +
                    `⚠️ Risco de ruptura de enxoval hospitalar/hoteleiro.\n` +
                    `_Acionado via Motor de Regras Datalytics_`

                  dispatchAlert({
                    titulo: `Alerta de Risco de SLA (${atrasadosReais.length} atraso(s))`,
                    mensagem: text,
                    cliente: top[0]?.cliente,
                    expedicao_id: top[0]?.id,
                    tipo: 'atrasado',
                    media_url: chartUrl,
                  })
                }}
                className="w-full sm:w-auto justify-center flex items-center gap-2 whitespace-nowrap px-4 py-2 rounded-lg text-xs font-bold transition-transform hover:scale-105 shadow-md disabled:opacity-50 shrink-0"
                style={{ background: '#ef4444', color: 'white' }}
              >
                <span>📲</span>
                {sending ? 'Disparando...' : 'Alertar Risco de SLA'}
              </button>
            </div>
          )}

          {/* KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 sm:gap-3">
            <FilterCard label="Total Previsto" value={stats.total} onClick={() => setActiveModal('total')} />
            <FilterCard label="No Prazo" value={stats.no_prazo} color="var(--color-status-ok)" onClick={() => setActiveModal('no_prazo')} />
            <FilterCard label="Próximos (≤30m)" value={stats.proximos} color="var(--color-status-warning)" onClick={() => setActiveModal('proximo')} />
            <FilterCard label="Atrasados" value={stats.atrasados} color="var(--color-status-danger)" onClick={() => setActiveModal('atrasados')} />
            <FilterCard label="Concluídos" value={stats.concluidos} color="var(--color-elis-teal)" className="col-span-2 md:col-span-1" onClick={() => setActiveModal('expedidos')} />
          </div>

          {/* Main Dock Schedule: Mobile Operational Cards (<md) + Desktop Table (>=md) */}
          <div className="card-glass overflow-hidden">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-3.5 sm:p-4 border-b border-white/5 gap-3">
              <h3 className="text-sm font-semibold m-0" style={{ color: 'var(--color-text-secondary)' }}>
                🚚 Programação Diária de Doca ({filtered.length})
              </h3>
              <FilterBar filters={filterConfigs} />
            </div>

            {/* MOBILE OPERATIONAL CARD VIEW (< 768px) */}
            <div className="md:hidden divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {filtered.length === 0 ? (
                <div className="text-center py-8 text-xs px-4" style={{ color: 'var(--color-text-muted)' }}>
                  Nenhuma expedição encontrada para os filtros selecionados.
                </div>
              ) : (
                filtered.map(exp => {
                  const cfg = STATUS_CONFIG[exp.status] || STATUS_CONFIG.pendente
                  const coletadoD1 = exp.coletado_d1_kg || exp.peso_previsto_kg || 0
                  const indiceD1 = exp.indice_d1_pct ?? 100
                  const isRuleBroken = Boolean(exp.quebra_regra_d1)
                  const isRotaAvulsa = Boolean(exp.observacoes?.includes('[ROTA_AVULSA]'))
                  const hasCheckin = Boolean(exp.observacoes?.includes('[CHECKIN_DOCA'))
                  const turnoLabel = exp.turno === 'manha' ? 'Manhã' : exp.turno === 'tarde' ? 'Tarde' : 'Noite'

                  return (
                    <div
                      key={exp.id}
                      className="p-3.5 space-y-2.5"
                      style={{
                        background: cfg.bg,
                        borderLeft:
                          exp.status === 'atrasado'
                            ? '3px solid var(--color-status-danger)'
                            : exp.status === 'proximo'
                            ? '3px solid var(--color-status-warning)'
                            : '3px solid transparent',
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setSelectedClientForModal(exp.cliente)}
                            className="font-bold text-sm text-left hover:underline leading-snug block"
                            style={{ color: 'var(--color-text-primary)' }}
                          >
                            {exp.cliente}
                          </button>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                              {turnoLabel}
                            </span>
                            {isRotaAvulsa && (
                              <span
                                className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                                style={{ background: 'rgba(59,130,246,0.16)', color: 'var(--color-status-info)' }}
                              >
                                🚛 Rota Avulsa
                              </span>
                            )}
                            {hasCheckin && exp.status !== 'concluido' && (
                              <span
                                className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                                style={{ background: 'rgba(0,155,152,0.16)', color: 'var(--color-elis-teal)' }}
                              >
                                📍 Motorista na Doca
                              </span>
                            )}
                            {isRuleBroken && (
                              <button
                                type="button"
                                onClick={() => setOpenD1PopoverId(openD1PopoverId === exp.id ? null : exp.id)}
                                className="text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1"
                                style={{ background: 'var(--color-status-danger)', color: 'white' }}
                              >
                                ⚠️ D-1 ({indiceD1.toFixed(0)}%)
                              </button>
                            )}
                          </div>
                        </div>

                        <div
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full shrink-0"
                          style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
                        >
                          <span className={`status-dot ${cfg.dot}`} />
                          <span className="text-[11px] font-semibold" style={{ color: 'var(--color-text-secondary)' }}>
                            {cfg.label}
                          </span>
                        </div>
                      </div>

                      {isRuleBroken && openD1PopoverId === exp.id && (
                        <div
                          className="p-3 rounded-xl text-xs space-y-2"
                          style={{
                            background: 'var(--color-surface-2)',
                            border: '1px solid var(--color-status-danger)',
                          }}
                        >
                          <div className="flex justify-between items-center font-bold text-red-400">
                            <span>Alerta Regra 94% (Débito D-1)</span>
                            <button type="button" onClick={() => setOpenD1PopoverId(null)} className="opacity-70 px-1">
                              ✕
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-[11px]">
                            <div>
                              <span style={{ color: 'var(--color-text-muted)' }}>Demanda c/ D-1: </span>
                              <strong className="font-mono">{Math.round(coletadoD1).toLocaleString('pt-BR')} kg</strong>
                            </div>
                            <div>
                              <span style={{ color: 'var(--color-text-muted)' }}>Programado D0: </span>
                              <strong className="font-mono">{(exp.peso_previsto_kg || 0).toLocaleString('pt-BR')} kg</strong>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="w-full py-2 rounded-lg text-white text-xs font-bold flex items-center justify-center gap-1.5"
                            style={{ background: '#25D366' }}
                            onClick={() => {
                              setOpenD1PopoverId(null)
                              const msg =
                                `🚨 *ALERTA DATALYTICS — Quebra de Regra D-1 (<94%)*\n\n` +
                                `📋 *Cliente:* ${exp.cliente}\n` +
                                `⏰ *Janela:* ${exp.horario_planejado?.slice(0, 5)}\n` +
                                `📦 Demanda acumulada D-1: *${Math.round(coletadoD1).toLocaleString('pt-BR')} kg*\n` +
                                `🚚 Programado hoje: *${(exp.peso_previsto_kg || 0).toLocaleString('pt-BR')} kg*\n` +
                                `⚠️ *Cobertura: ${indiceD1.toFixed(1)}%* (Meta ≥ 94%)`

                              dispatchAlert({
                                titulo: `Alerta Regra D-1 — ${exp.cliente}`,
                                mensagem: msg,
                                cliente: exp.cliente,
                                expedicao_id: exp.id,
                                tipo: 'proximo_limite',
                              })
                            }}
                          >
                            <span>📲</span> Notificar Supervisão
                          </button>
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl text-center" style={{ background: 'var(--color-surface-2)' }}>
                        <div>
                          <p className="text-[10px] uppercase" style={{ color: 'var(--color-text-muted)' }}>Planejado</p>
                          <p className="font-mono text-xs font-bold mt-0.5">{exp.horario_planejado?.slice(0, 5)}</p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase" style={{ color: 'var(--color-text-muted)' }}>Realizado</p>
                          <p
                            className="font-mono text-xs font-bold mt-0.5"
                            style={{ color: exp.horario_real ? 'var(--color-elis-teal)' : 'var(--color-text-muted)' }}
                          >
                            {exp.horario_real?.slice(0, 5) || '—'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase" style={{ color: 'var(--color-text-muted)' }}>Volume</p>
                          <p className="font-mono text-xs font-bold mt-0.5">
                            {(exp.peso_previsto_kg || 0).toLocaleString('pt-BR')} kg
                          </p>
                        </div>
                      </div>

                      {exp.status !== 'concluido' ? (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmTarget({
                                id: exp.id,
                                cliente: exp.cliente,
                                horario_planejado: exp.horario_planejado,
                                peso_previsto_kg: exp.peso_previsto_kg,
                                origemLabel: 'Farol da Expedição — Doca',
                              })
                            }
                            className="flex-1 text-xs py-2.5 rounded-xl font-bold transition-all active:scale-98 shadow-md"
                            style={{
                              background:
                                exp.status === 'atrasado' || exp.status === 'proximo'
                                  ? 'var(--color-verde-sustentavel-dark)'
                                  : 'var(--color-elis-teal)',
                              color: 'white',
                            }}
                          >
                            ✅ CONCLUIR ROTA
                          </button>
                          <button
                            type="button"
                            onClick={() => setQrModalExpId(exp.id)}
                            className="px-3 py-2.5 rounded-xl text-xs font-bold shrink-0"
                            style={{
                              background: 'var(--color-surface-2)',
                              color: 'var(--color-elis-teal)',
                              border: '1px solid rgba(0,155,152,0.3)',
                            }}
                            title="QR Code para App Motorista"
                          >
                            📱 QR
                          </button>
                        </div>
                      ) : (
                        <div className="text-center py-1 text-xs font-semibold" style={{ color: 'var(--color-status-ok)' }}>
                          ✓ Expedido ({(exp.peso_expedido_kg || exp.peso_previsto_kg || 0).toLocaleString('pt-BR')} kg)
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>

            {/* DESKTOP TABLE VIEW (>= 768px) */}
            <div className="hidden md:flex">
              <div className="flex-1 overflow-auto" style={{ maxHeight: '60vh' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th>Cliente</th>
                      <th>Turno</th>
                      <th>Planejado</th>
                      <th>Realizado</th>
                      <th>Peso (kg)</th>
                      <th>Ação Operacional</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="text-center py-8" style={{ color: 'var(--color-text-muted)' }}>
                          Nenhuma expedição encontrada para os filtros selecionados.
                        </td>
                      </tr>
                    ) : (
                      filtered.map((exp, rowIdx) => {
                        const cfg = STATUS_CONFIG[exp.status] || STATUS_CONFIG.pendente
                        const coletadoD1 = exp.coletado_d1_kg || exp.peso_previsto_kg || 0
                        const indiceD1 = exp.indice_d1_pct ?? 100
                        const isRuleBroken = Boolean(exp.quebra_regra_d1)
                        const isRotaAvulsa = Boolean(exp.observacoes?.includes('[ROTA_AVULSA]'))
                        const hasCheckin = Boolean(exp.observacoes?.includes('[CHECKIN_DOCA'))
                        const dropDownInsteadOfUp = rowIdx < 2

                        return (
                          <tr
                            key={exp.id}
                            style={{
                              background: cfg.bg,
                              borderLeft:
                                exp.status === 'atrasado'
                                  ? '3px solid var(--color-status-danger)'
                                  : '3px solid transparent',
                            }}
                          >
                            <td>
                              <div className="flex items-center gap-2">
                                <span className={`status-dot ${cfg.dot}`} />
                                <span className="text-xs font-medium" style={{ color: 'var(--color-text-secondary)' }}>
                                  {cfg.label}
                                </span>
                              </div>
                            </td>
                            <td className="font-medium relative">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedClientForModal(exp.cliente)}
                                  className="hover:underline transition-colors text-left font-bold"
                                  style={{ color: 'var(--color-text-primary)' }}
                                >
                                  {exp.cliente}
                                </button>

                                {isRotaAvulsa && (
                                  <span
                                    className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                                    style={{ background: 'rgba(59,130,246,0.16)', color: 'var(--color-status-info)' }}
                                  >
                                    🚛 Rota Avulsa
                                  </span>
                                )}

                                {hasCheckin && exp.status !== 'concluido' && (
                                  <span
                                    className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                                    style={{ background: 'rgba(0,155,152,0.16)', color: 'var(--color-elis-teal)' }}
                                  >
                                    📍 Na Doca
                                  </span>
                                )}

                                {isRuleBroken && (
                                  <div className="relative">
                                    <button
                                      type="button"
                                      onClick={e => {
                                        e.stopPropagation()
                                        setOpenD1PopoverId(openD1PopoverId === exp.id ? null : exp.id)
                                      }}
                                      className="text-[10px] font-bold px-2 py-0.5 rounded-full cursor-pointer flex items-center gap-1"
                                      style={{ background: 'var(--color-status-danger)', color: 'white' }}
                                    >
                                      ⚠️ D-1 ({indiceD1.toFixed(0)}%)
                                    </button>

                                    {openD1PopoverId === exp.id && (
                                      <div
                                        className={`absolute left-0 ${dropDownInsteadOfUp ? 'top-full mt-2' : 'bottom-full mb-2'} w-64 p-3.5 rounded-xl text-[11px] z-50 shadow-2xl`}
                                        style={{
                                          background: 'var(--color-surface-1)',
                                          border: '1px solid var(--color-status-danger)',
                                          color: 'var(--color-text-primary)',
                                        }}
                                      >
                                        <div className="flex justify-between items-center mb-2 pb-1 border-b border-red-500/30">
                                          <p className="font-bold text-red-400">Alerta Regra 94% (D-1)</p>
                                          <button
                                            type="button"
                                            onClick={() => setOpenD1PopoverId(null)}
                                            className="opacity-60 hover:opacity-100"
                                          >
                                            ✕
                                          </button>
                                        </div>
                                        <div className="space-y-1 mb-2">
                                          <div className="flex justify-between">
                                            <span style={{ color: 'var(--color-text-muted)' }}>Demanda c/ D-1:</span>
                                            <span className="font-mono">{Math.round(coletadoD1).toLocaleString('pt-BR')} kg</span>
                                          </div>
                                          <div className="flex justify-between">
                                            <span style={{ color: 'var(--color-text-muted)' }}>Programado D0:</span>
                                            <span className="font-mono">{(exp.peso_previsto_kg || 0).toLocaleString('pt-BR')} kg</span>
                                          </div>
                                        </div>
                                        <p className="font-bold text-center bg-red-500/15 py-1 rounded text-red-400">
                                          Cobertura: {indiceD1.toFixed(1)}% (Meta ≥ 94%)
                                        </p>
                                        <button
                                          type="button"
                                          className="mt-2.5 w-full py-2 rounded-lg text-white font-bold flex items-center justify-center gap-1.5"
                                          style={{ background: '#25D366' }}
                                          onClick={() => {
                                            setOpenD1PopoverId(null)
                                            const msg =
                                              `🚨 *ALERTA DATALYTICS — Quebra de Regra D-1 (<94%)*\n\n` +
                                              `📋 *Cliente:* ${exp.cliente}\n` +
                                              `⏰ *Janela:* ${exp.horario_planejado?.slice(0, 5)}\n` +
                                              `📦 Demanda acumulada D-1: *${Math.round(coletadoD1).toLocaleString('pt-BR')} kg*\n` +
                                              `🚚 Programado hoje: *${(exp.peso_previsto_kg || 0).toLocaleString('pt-BR')} kg*\n` +
                                              `⚠️ *Cobertura: ${indiceD1.toFixed(1)}%* (Meta ≥ 94%)`

                                            dispatchAlert({
                                              titulo: `Alerta Regra D-1 — ${exp.cliente}`,
                                              mensagem: msg,
                                              cliente: exp.cliente,
                                              expedicao_id: exp.id,
                                              tipo: 'proximo_limite',
                                            })
                                          }}
                                        >
                                          <span>📲</span> Notificar Supervisão
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>
                            <td className="text-xs capitalize" style={{ color: 'var(--color-text-muted)' }}>
                              {exp.turno === 'manha' ? 'Manhã' : exp.turno === 'tarde' ? 'Tarde' : 'Noite'}
                            </td>
                            <td className="font-mono text-sm">{exp.horario_planejado?.slice(0, 5)}</td>
                            <td
                              className="font-mono text-sm"
                              style={{ color: exp.horario_real ? 'var(--color-elis-teal)' : 'var(--color-text-muted)' }}
                            >
                              {exp.horario_real?.slice(0, 5) || '—'}
                            </td>
                            <td className="font-mono">
                              {(exp.status === 'concluido' ? exp.peso_expedido_kg || exp.peso_previsto_kg : exp.peso_previsto_kg || 0).toLocaleString('pt-BR')}
                            </td>
                            <td>
                              {exp.status !== 'concluido' ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmTarget({
                                        id: exp.id,
                                        cliente: exp.cliente,
                                        horario_planejado: exp.horario_planejado,
                                        peso_previsto_kg: exp.peso_previsto_kg,
                                        origemLabel: 'Farol da Expedição — Doca',
                                      })
                                    }
                                    className="text-xs px-3 py-1.5 rounded-lg font-bold transition-all hover:scale-105 shadow-md whitespace-nowrap"
                                    style={{
                                      background:
                                        exp.status === 'atrasado' || exp.status === 'proximo'
                                          ? 'var(--color-verde-sustentavel-dark)'
                                          : 'var(--color-elis-teal)',
                                      color: 'white',
                                    }}
                                  >
                                    ✅ CONCLUIR
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setQrModalExpId(exp.id)}
                                    className="text-xs px-2 py-1.5 rounded-lg font-bold transition-all hover:scale-105"
                                    style={{
                                      background: 'var(--color-surface-2)',
                                      color: 'var(--color-elis-teal)',
                                      border: '1px solid rgba(0,155,152,0.3)',
                                    }}
                                    title="QR Code App Motorista para esta carga"
                                  >
                                    📱
                                  </button>
                                </div>
                              ) : (
                                <span className="text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--color-status-ok)' }}>
                                  ✓ Expedido
                                </span>
                              )}
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Timeline Heatmap */}
          <div className="card-glass p-4 sm:p-6">
            <h3 className="text-sm font-semibold mb-4" style={{ color: 'var(--color-text-secondary)' }}>
              🕐 Concentração de Janelas na Doca (06h às 21h)
            </h3>
            <div className="grid grid-cols-8 sm:grid-cols-[repeat(16,minmax(0,1fr))] gap-1.5 items-end">
              {Array.from({ length: 16 }, (_, i) => i + 6).map(hour => {
                const count = expedicoes.filter(e => parseInt(e.horario_planejado?.slice(0, 2) || '0', 10) === hour).length
                const maxCount = Math.max(
                  1,
                  ...Array.from({ length: 16 }, (_, i) =>
                    expedicoes.filter(e => parseInt(e.horario_planejado?.slice(0, 2) || '0', 10) === i + 6).length
                  )
                )
                const intensity = count / maxCount
                return (
                  <div key={hour} className="flex flex-col items-center gap-1 min-w-0">
                    <div
                      className="w-full rounded-sm transition-all"
                      style={{
                        height: `${Math.max(8, intensity * 56)}px`,
                        background:
                          count === 0
                            ? 'var(--color-surface-3)'
                            : `rgba(0, 155, 152, ${0.25 + intensity * 0.75})`,
                      }}
                      title={`${hour}h: ${count} expedição(ões)`}
                    />
                    <span className="text-[9px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
                      {hour}h
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </>
      )}

      {/* Confirmation Modal Before Concluding Any Route */}
      <ConfirmConcluirModal
        target={confirmTarget}
        entradaPlantaKg={resumo.entrada_total}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={handleConfirmConcluir}
      />

      {/* QR Code Modal for Rapid Driver App Access */}
      {qrModalExpId !== null && (
        <QRCodeModal
          onClose={() => setQrModalExpId(null)}
          expedicoes={expedicoes}
          selectedDate={selectedDate}
          initialExpId={qrModalExpId}
        />
      )}

      {activeModal && (
        <KPIDetailModal
          variant={activeModal}
          onClose={() => setActiveModal(null)}
          expedicoes={expedicoes}
          stats={stats}
          resumo={resumo}
          porCliente={porCliente}
        />
      )}

      {/* Modal Inteligente de Rota Avulsa */}
      {isModalRotaOpen && (
        <div className="kpi-modal-overlay" onClick={() => setIsModalRotaOpen(false)}>
          <div className="kpi-modal-container" style={{ maxWidth: '600px' }} onClick={e => e.stopPropagation()}>
            <div className="kpi-modal-header">
              <div>
                <h3>➕ Despachar Rota Avulsa Inteligente</h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                  Cálculo automático de veículo disponível e impacto real no Custo Oculto da planta
                </p>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setIsModalRotaOpen(false)}>
                ✕
              </button>
            </div>

            <div className="kpi-modal-body space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--color-text-muted)' }}>
                    Cliente / Contrato *
                  </label>
                  <select
                    className="w-full rounded-lg p-2.5 text-xs outline-none"
                    style={{
                      background: 'var(--color-surface-2)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--color-text-primary)',
                    }}
                    value={rotaCliente}
                    onChange={e => setRotaCliente(e.target.value)}
                  >
                    <option value="">Selecione o cliente...</option>
                    {clientesDisponiveisRota.map(c => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--color-text-muted)' }}>
                    Volume Complementar (kg)
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={10000}
                    step={50}
                    value={rotaPeso}
                    onChange={e => setRotaPeso(Math.max(50, Number(e.target.value)))}
                    className="w-full rounded-lg p-2.5 text-xs font-mono outline-none"
                    style={{
                      background: 'var(--color-surface-2)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--color-text-primary)',
                    }}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--color-text-muted)' }}>
                    Janela de Saída (BRT)
                  </label>
                  <input
                    type="time"
                    value={rotaHorario}
                    onChange={e => setRotaHorario(e.target.value)}
                    className="w-full rounded-lg p-2.5 text-xs font-mono outline-none"
                    style={{
                      background: 'var(--color-surface-2)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--color-text-primary)',
                    }}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--color-text-muted)' }}>
                    Motivo da Viagem Extra
                  </label>
                  <select
                    value={rotaMotivo}
                    onChange={e => setRotaMotivo(e.target.value)}
                    className="w-full rounded-lg p-2.5 text-xs outline-none"
                    style={{
                      background: 'var(--color-surface-2)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--color-text-primary)',
                    }}
                  >
                    <option>Complemento Regra 94% (D-1)</option>
                    <option>Urgência Cirúrgica Hospitalar</option>
                    <option>Contingência da Rota Principal</option>
                  </select>
                </div>
              </div>

              {rotaCliente && (
                <div
                  className="rounded-xl p-4 space-y-3"
                  style={{
                    background: 'rgba(0, 155, 152, 0.08)',
                    border: '1px solid rgba(0, 155, 152, 0.28)',
                  }}
                >
                  <p className="text-xs font-bold flex items-center gap-2" style={{ color: 'var(--color-elis-teal)' }}>
                    🤖 Recomendação do Motor Logístico Datalytics
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div
                      className="p-3 rounded-lg"
                      style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
                    >
                      <p className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--color-text-muted)' }}>
                        Veículo Otimizado
                      </p>
                      <p className="text-xs font-bold mt-1" style={{ color: 'var(--color-text-primary)' }}>
                        🚛 {veiculoSugerido}
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25">
                      <p className="text-[10px] uppercase tracking-wider text-red-400">
                        Impacto Custo Oculto
                      </p>
                      <p className="text-lg font-mono font-extrabold text-red-400 mt-0.5">
                        + R$ {custoEstimadoRota.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalRotaOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold"
                  style={{
                    background: 'var(--color-surface-3)',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!rotaCliente || savingRota}
                  onClick={handleExecutarRotaAvulsa}
                  className="px-5 py-2 rounded-lg text-xs font-bold text-white shadow-lg transition-transform hover:scale-105 disabled:opacity-40"
                  style={{ background: 'var(--color-elis-teal)' }}
                >
                  {savingRota ? 'Programando...' : 'Confirmar & Programar na Doca'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedClientForModal && (
        <ClientModal
          clienteNome={selectedClientForModal}
          onClose={() => setSelectedClientForModal(null)}
        />
      )}

      {showIngestion && <IngestionModal onClose={() => setShowIngestion(false)} />}
    </div>
  )
}

function FilterCard({
  label,
  value,
  color,
  className = '',
  onClick,
}: {
  label: string
  value: number
  color?: string
  className?: string
  onClick: () => void
}) {
  return (
    <button type="button" onClick={onClick} className={`kpi-card text-left transition-all hover:scale-[1.02] ${className}`}>
      <p className="text-[11px] sm:text-xs truncate" style={{ color: 'var(--color-text-muted)' }}>
        {label}
      </p>
      <p className="font-mono text-xl font-bold mt-1" style={{ color: color || 'var(--color-text-primary)' }}>
        {value}
      </p>
      <span className="text-[10px] mt-1.5 block" style={{ color: 'var(--color-text-muted)', opacity: 0.65 }}>
        Toque para detalhes
      </span>
    </button>
  )
}
