import { useState } from 'react'
import ClientModal from '../components/ClientModal'
import DatePicker from '../components/DatePicker'
import ConfirmConcluirModal, { type ConfirmConcluirTarget } from '../components/ConfirmConcluirModal'
import QRCodeModal from '../components/QRCodeModal'
import {
  OperationalDataQualityBanner,
  OperationalErrorAlert,
  OperationalSkeleton,
  OperationalSyncBanner,
} from '../components/OperationalLoader'
import { useAuth } from '../contexts/AuthContext'
import { useOperational } from '../contexts/OperationalContext'
import { useToast } from '../contexts/ToastContext'
import { useExpedicao, useProducao, type Expedicao } from '../hooks/useData'

type Stage = 'sujo' | 'lavando' | 'secando' | 'dobrando' | 'disponivel'

const STAGES: { key: Stage; label: string; icon: string; color: string; bg: string }[] = [
  { key: 'sujo',       label: 'Sujo / Recepção',    icon: '📥', color: '#ef4444', bg: 'rgba(239,68,68,0.1)' },
  { key: 'lavando',    label: 'Lavagem',            icon: '🧼', color: '#3b82f6', bg: 'rgba(59,130,246,0.1)' },
  { key: 'secando',    label: 'Secagem',            icon: '🌀', color: '#f59e0b', bg: 'rgba(245,158,11,0.1)' },
  { key: 'dobrando',   label: 'Dobragem/Calandria', icon: '👔', color: '#06b6d4', bg: 'rgba(6,182,212,0.1)' },
  { key: 'disponivel', label: 'Disponível',         icon: '✅', color: '#10b981', bg: 'rgba(16,185,129,0.1)' },
]

const STATUS_META: Record<string, { label: string; color: string; bg: string }> = {
  concluido: { label: 'Expedido / Concluído', color: '#10b981', bg: 'rgba(16,185,129,0.12)' },
  atrasado:  { label: 'Atrasado',             color: '#ef4444', bg: 'rgba(239,68,68,0.12)' },
  proximo:   { label: 'Próximo (≤30m)',       color: '#f59e0b', bg: 'rgba(245,158,11,0.12)' },
  no_prazo:  { label: 'No Prazo',             color: '#009B98', bg: 'rgba(0,155,152,0.12)' },
  pendente:  { label: 'Pendente',             color: '#64748b', bg: 'rgba(100,116,139,0.12)' },
}

export default function Rastreabilidade() {
  const { user } = useAuth()
  const toast = useToast()
  const { selectedDate, setSelectedDate, selectedPlant, selectedPlantFilter } = useOperational()
  const {
    expedicoes,
    stats,
    loading: loadingExp,
    refreshing: refreshingExp,
    error: errorExp,
    refetch: refetchExp,
    concluir,
  } = useExpedicao(selectedDate, selectedPlantFilter)
  const {
    resumo,
    qualidadeDados,
    loading: loadingProd,
    refreshing: refreshingProd,
    error: errorProd,
    refetch: refetchProd,
  } = useProducao(selectedDate, selectedPlantFilter)

  const [selectedClient, setSelectedClient] = useState<string | null>(null)
  const [selectedStageFilter, setSelectedStageFilter] = useState<Stage | 'todos'>('todos')
  const [viewMode, setViewMode] = useState<'gestor' | 'expedidor'>(() =>
    user?.perfil === 'expedidor' ? 'expedidor' : 'gestor'
  )
  const [confirmTarget, setConfirmTarget] = useState<ConfirmConcluirTarget | null>(null)
  const [qrModalExpId, setQrModalExpId] = useState<string | null>(null)

  const isLoading = loadingExp || loadingProd
  const isRefreshing = refreshingExp || refreshingProd
  const loadError = errorExp || errorProd

  const handleConfirmConcluir = async (id: string, pesoConfirmado: number) => {
    const cliente = confirmTarget?.cliente || 'Contrato'
    try {
      const res = await concluir(id, pesoConfirmado)
      setConfirmTarget(null)
      if (res?.already_concluded) {
        toast.info(`Carga de ${cliente} já estava concluída`, 'Nenhuma saída duplicada foi registrada.')
      } else {
        toast.success(
          `Carga de ${cliente} expedida!`,
          `${pesoConfirmado.toLocaleString('pt-BR')} kg sincronizados com Dashboard, Produção e Expedição.`
        )
      }
    } catch (e) {
      toast.error('Falha ao concluir expedição', e instanceof Error ? e.message : 'Verifique sua permissão.')
    }
  }

  const openConfirm = (exp: Expedicao) => {
    setConfirmTarget({
      id: exp.id,
      cliente: exp.cliente,
      horario_planejado: exp.horario_planejado,
      peso_previsto_kg: exp.peso_previsto_kg,
      origemLabel: 'Rastreabilidade RFID — Liberação de Doca',
    })
  }

  const activeStageMeta = STAGES.find(s => s.key === selectedStageFilter)

  return (
    <div className="space-y-4 sm:space-y-6" style={{ animation: 'var(--animate-in)' }}>
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold m-0" style={{ color: 'var(--color-text-primary)' }}>
            Rastreabilidade RFID da Planta
          </h2>
          <p className="text-xs mt-1" style={{ color: 'var(--color-text-muted)' }}>
            {selectedPlant.name} ({selectedPlant.uf}) • Fluxo operacional por etapas e cargas reais da programação
          </p>
        </div>

        <div className="w-full lg:w-auto flex flex-wrap items-center gap-2">
          <DatePicker value={selectedDate} onChange={setSelectedDate} placeholder="Hoje" />

          {/* Toggle de Visão */}
          <div className="flex flex-1 sm:flex-initial rounded-xl overflow-hidden border" style={{ borderColor: 'var(--border-subtle)' }}>
            <button
              type="button"
              onClick={() => setViewMode('gestor')}
              className="flex-1 sm:flex-initial px-3.5 py-2 text-xs font-bold transition-all whitespace-nowrap"
              style={{
                background: viewMode === 'gestor' ? 'var(--color-elis-teal)' : 'var(--color-surface-2)',
                color: viewMode === 'gestor' ? 'white' : 'var(--color-text-muted)',
              }}
            >
              🏭 Gestor
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expedidor')}
              className="flex-1 sm:flex-initial px-3.5 py-2 text-xs font-bold transition-all whitespace-nowrap"
              style={{
                background: viewMode === 'expedidor' ? '#f59e0b' : 'var(--color-surface-2)',
                color: viewMode === 'expedidor' ? 'white' : 'var(--color-text-muted)',
              }}
            >
              🚚 Expedidor
            </button>
          </div>

          <button
            type="button"
            onClick={() => setQrModalExpId('')}
            className="px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
            style={{
              background: 'rgba(0, 155, 152, 0.14)',
              color: 'var(--color-elis-teal)',
              border: '1px solid rgba(0, 155, 152, 0.35)',
            }}
          >
            📱 QR Motorista
          </button>

          {/* Status real da fonte RFID */}
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-lg"
            style={{ background: 'var(--color-surface-2)', border: '1px solid rgba(245,158,11,0.35)' }}
          >
            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: '#f59e0b' }} />
            <span className="text-xs font-mono font-medium whitespace-nowrap" style={{ color: '#f59e0b' }}>
              RFID: sem fonte ativa
            </span>
          </div>
        </div>
      </div>

      {/* Explicit Honest RFID Source Banner */}
      <div
        className="rounded-xl p-3.5 sm:p-4 flex items-start gap-3 border-l-4"
        style={{
          background: 'rgba(245, 158, 11, 0.08)',
          border: '1px solid rgba(245, 158, 11, 0.28)',
          borderLeftColor: '#f59e0b',
        }}
      >
        <span className="text-xl shrink-0">📡</span>
        <div className="min-w-0 space-y-1">
          <p className="text-xs sm:text-sm font-bold" style={{ color: '#f59e0b' }}>
            Leituras RFID por peça/etapa indisponíveis — aguardando tabela/view no Supabase
          </p>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
            Nenhuma fonte de portais UHF/RFID foi encontrada no schema atual (<code className="font-mono">setup.sql</code> / API).
            Os contadores por setor permanecem exibidos como <strong>— (indisponível)</strong> sem dados fictícios.
            Para integrar leituras reais, informe o nome da tabela/view RFID e os campos (ex.: <code className="font-mono">cliente, setor/etapa, quantidade_pecas, data, planta, lido_em</code>).
            Abaixo são exibidos os <strong>contratos reais</strong> da programação (<code className="font-mono">expedicao_diaria</code>).
          </p>
        </div>
      </div>

      <OperationalSyncBanner loading={isLoading} refreshing={isRefreshing} moduleName="a Rastreabilidade RFID" />

      <OperationalErrorAlert
        error={loadError}
        contextLabel="a rastreabilidade / expedição"
        onRetry={() => {
          refetchExp()
          refetchProd()
        }}
      />

      {isLoading ? (
        <OperationalSkeleton kpiCount={5} />
      ) : (
        <>
          <OperationalDataQualityBanner qualidade={qualidadeDados} />

          {/* ============================================================ */}
          {/* VISÃO EXPEDIDOR (contratos reais + status RFID honesto)       */}
          {/* ============================================================ */}
          {viewMode === 'expedidor' && (
            <div style={{ animation: 'var(--animate-in)' }}>
              <div
                className="flex items-start sm:items-center gap-3 p-3.5 sm:p-4 rounded-xl mb-4"
                style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)' }}
              >
                <span className="text-2xl shrink-0">🚚</span>
                <div>
                  <p className="text-xs sm:text-sm font-bold" style={{ color: '#f59e0b' }}>
                    Painel do Expedidor — Conferência de Cargas Reais ({stats.concluidos}/{stats.total} concluídas)
                  </p>
                  <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--color-text-muted)' }}>
                    Conferência de peças via RFID aguardando integração. Você já pode liberar/concluir rotas reais com confirmação explícita ou enviar o QR Code ao motorista.
                  </p>
                </div>
              </div>

              {expedicoes.length === 0 ? (
                <div className="card-glass p-8 text-center text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  Nenhuma carga real cadastrada em <code className="font-mono">expedicao_diaria</code> para a data e planta selecionadas.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {expedicoes.map(exp => {
                    const isDone = exp.status === 'concluido'
                    const stMeta = STATUS_META[exp.status] || STATUS_META.pendente
                    const hasCheckin = Boolean(exp.observacoes?.includes('[CHECKIN_DOCA'))
                    const hasBaixaMobile = Boolean(exp.observacoes?.includes('[BAIXA_MOBILE'))

                    return (
                      <div
                        key={exp.id}
                        className="card-glass rounded-2xl overflow-hidden flex flex-col"
                        style={{
                          border: `2px solid ${isDone ? 'rgba(16,185,129,0.35)' : stMeta.color + '44'}`,
                          background: isDone ? 'rgba(16,185,129,0.06)' : 'var(--color-surface-1)',
                        }}
                      >
                        <div
                          className="px-4 py-2 flex items-center justify-between gap-2"
                          style={{ background: stMeta.bg }}
                        >
                          <span className="text-[11px] sm:text-xs font-extrabold tracking-wider" style={{ color: stMeta.color }}>
                            {stMeta.label.toUpperCase()}
                          </span>
                          <span className="text-[10px] font-mono shrink-0" style={{ color: 'var(--color-text-muted)' }}>
                            {exp.horario_real ? `Real ${exp.horario_real.slice(0, 5)}` : `Prev ${exp.horario_planejado?.slice(0, 5)}`}
                          </span>
                        </div>

                        <div className="p-4 sm:p-5 flex-1 flex flex-col">
                          <button
                            type="button"
                            onClick={() => setSelectedClient(exp.cliente)}
                            className="font-bold text-base sm:text-lg text-left hover:underline mb-1 block"
                            style={{ color: 'var(--color-text-primary)' }}
                          >
                            {exp.cliente}
                          </button>
                          <p className="text-[10px] font-mono mb-3" style={{ color: 'var(--color-text-muted)' }}>
                            Planta {exp.planta || 'CNN'} • Turno {exp.turno || '—'}
                          </p>

                          {(hasCheckin || hasBaixaMobile) && (
                            <div className="flex flex-wrap gap-1.5 mb-3">
                              {hasCheckin && !isDone && (
                                <span
                                  className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                                  style={{ background: 'rgba(0,155,152,0.16)', color: 'var(--color-elis-teal)' }}
                                >
                                  📍 Check-in na Doca
                                </span>
                              )}
                              {hasBaixaMobile && (
                                <span
                                  className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                                  style={{ background: 'rgba(16,185,129,0.16)', color: '#10b981' }}
                                >
                                  📱 Baixa via App Motorista
                                </span>
                              )}
                            </div>
                          )}

                          <div className="grid grid-cols-3 gap-2 mb-4">
                            <div className="text-center p-2 rounded-xl" style={{ background: 'var(--color-surface-2)' }}>
                              <p className="text-[10px] uppercase font-bold mb-0.5" style={{ color: 'var(--color-text-muted)' }}>Previsto</p>
                              <p className="text-sm font-mono font-extrabold" style={{ color: 'var(--color-text-primary)' }}>
                                {(exp.peso_previsto_kg || 0).toLocaleString('pt-BR')}
                              </p>
                              <p className="text-[9px]" style={{ color: 'var(--color-text-muted)' }}>kg</p>
                            </div>
                            <div className="text-center p-2 rounded-xl" style={{ background: 'var(--color-surface-2)' }}>
                              <p className="text-[10px] uppercase font-bold mb-0.5" style={{ color: 'var(--color-text-muted)' }}>Expedido</p>
                              <p className="text-sm font-mono font-extrabold" style={{ color: isDone ? '#10b981' : 'var(--color-text-muted)' }}>
                                {isDone ? (exp.peso_expedido_kg || 0).toLocaleString('pt-BR') : '—'}
                              </p>
                              <p className="text-[9px]" style={{ color: 'var(--color-text-muted)' }}>kg</p>
                            </div>
                            <div className="text-center p-2 rounded-xl" style={{ background: 'rgba(245,158,11,0.08)' }}>
                              <p className="text-[10px] uppercase font-bold mb-0.5" style={{ color: '#f59e0b' }}>RFID</p>
                              <p className="text-sm font-mono font-extrabold" style={{ color: '#f59e0b' }}>—</p>
                              <p className="text-[9px]" style={{ color: 'var(--color-text-muted)' }}>sem fonte</p>
                            </div>
                          </div>

                          <div className="mt-auto space-y-2">
                            {!isDone ? (
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => openConfirm(exp)}
                                  className="flex-1 py-2.5 px-3 rounded-xl font-extrabold text-xs text-white transition-all hover:scale-[1.01]"
                                  style={{ background: '#10b981' }}
                                >
                                  ✅ Liberar & Concluir Rota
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
                                  title="Abrir QR Code desta carga"
                                >
                                  📱 QR
                                </button>
                              </div>
                            ) : (
                              <div
                                className="w-full py-2.5 rounded-xl text-center text-xs font-bold"
                                style={{ background: 'rgba(16,185,129,0.15)', color: '#10b981' }}
                              >
                                🚚 Concluída às {exp.horario_real?.slice(0, 5) || '—'} ({(exp.peso_expedido_kg || 0).toLocaleString('pt-BR')} kg)
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* ============================================================ */}
          {/* VISÃO GESTOR — Pipeline 5 Etapas (RFID indisponível) + Cargas */}
          {/* ============================================================ */}
          {viewMode === 'gestor' && (
            <>
              <div className="card-glass p-4 sm:p-6" style={{ animation: 'var(--animate-in)' }}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4 sm:mb-5">
                  <h3 className="text-sm font-semibold m-0 flex items-center gap-2" style={{ color: 'var(--color-text-secondary)' }}>
                    🏭 Visão Geral da Planta — Pipeline por Setor (5 Etapas)
                  </h3>
                  <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full" style={{ background: 'rgba(245,158,11,0.12)', color: '#f59e0b' }}>
                    Telemetria RFID: Indisponível
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:items-stretch gap-2.5 lg:gap-0">
                  {STAGES.map((stage, i) => {
                    const isLast = i === STAGES.length - 1
                    const isSelected = selectedStageFilter === stage.key
                    return (
                      <div
                        key={stage.key}
                        className={`flex items-center lg:flex-1 lg:min-w-[120px] ${isLast ? 'col-span-2 sm:col-span-1' : ''}`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedStageFilter(isSelected ? 'todos' : stage.key)}
                          className={`w-full flex-1 flex flex-col items-center gap-1.5 sm:gap-2 p-3 sm:p-4 rounded-2xl border-2 transition-all hover:scale-[1.02] cursor-pointer ${isSelected ? 'scale-[1.02]' : ''}`}
                          style={{
                            background: isSelected ? stage.bg : 'rgba(255,255,255,0.02)',
                            borderColor: isSelected ? stage.color : 'var(--border-subtle)',
                            boxShadow: isSelected ? `0 0 18px ${stage.color}33` : 'none',
                          }}
                        >
                          <span className="text-xl sm:text-2xl">{stage.icon}</span>
                          <span className="text-[11px] font-bold text-center leading-tight" style={{ color: 'var(--color-text-muted)' }}>
                            {stage.label}
                          </span>
                          <span className="text-lg sm:text-xl font-mono font-extrabold" style={{ color: stage.color }}>
                            —
                          </span>
                          <span className="text-[10px] font-mono text-center" style={{ color: 'var(--color-text-muted)' }}>
                            Aguardando RFID
                          </span>
                        </button>
                        {i < STAGES.length - 1 && (
                          <div className="hidden lg:flex flex-col items-center px-1" style={{ color: 'var(--color-text-muted)' }}>
                            <span className="text-xl">→</span>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>

                {activeStageMeta && (
                  <div
                    className="mt-4 p-3 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs"
                    style={{ background: activeStageMeta.bg, border: `1px solid ${activeStageMeta.color}44` }}
                  >
                    <span style={{ color: 'var(--color-text-primary)' }}>
                      {activeStageMeta.icon} Filtro de etapa: <strong>{activeStageMeta.label}</strong> — sem leituras RFID cadastradas no banco para segmentar peças nesta etapa.
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedStageFilter('todos')}
                      className="text-xs px-2.5 py-1 rounded-lg font-bold"
                      style={{ background: 'var(--color-surface-2)', color: 'var(--color-text-primary)' }}
                    >
                      ✕ Limpar filtro
                    </button>
                  </div>
                )}
              </div>

              {/* Per-client real contracts + 5 stage columns (honestly unavailable) */}
              <div className="card-glass overflow-hidden" style={{ animation: 'var(--animate-in)' }}>
                <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 sm:p-4 border-b border-white/5">
                  <h3 className="text-sm font-semibold flex items-center gap-2 m-0" style={{ color: 'var(--color-text-secondary)' }}>
                    📋 Contratos Reais & Etapas RFID
                    <span className="text-[10px] px-2 py-0.5 rounded-full" style={{ background: 'rgba(0,155,152,0.15)', color: 'var(--color-elis-teal)' }}>
                      {expedicoes.length} carga(s)
                    </span>
                  </h3>
                  <span className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                    Fonte de contratos: <code className="font-mono">expedicao_diaria</code>
                  </span>
                </div>

                {expedicoes.length === 0 ? (
                  <div className="p-8 text-center text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    Nenhuma carga real encontrada para a data e planta selecionadas.
                  </div>
                ) : (
                  <>
                    {/* MOBILE CARDS (< 768px) */}
                    <div className="md:hidden divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                      {expedicoes.map(exp => {
                        const isDone = exp.status === 'concluido'
                        const stMeta = STATUS_META[exp.status] || STATUS_META.pendente
                        return (
                          <div key={exp.id} className="p-3.5 space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => setSelectedClient(exp.cliente)}
                                  className="font-bold text-sm text-left hover:underline"
                                  style={{ color: 'var(--color-text-primary)' }}
                                >
                                  {exp.cliente}
                                </button>
                                <p className="text-[10px] font-mono mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                                  Janela {exp.horario_planejado?.slice(0, 5)} • {(exp.peso_previsto_kg || 0).toLocaleString('pt-BR')} kg
                                </p>
                              </div>
                              <span
                                className="text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0"
                                style={{ background: stMeta.bg, color: stMeta.color }}
                              >
                                {stMeta.label}
                              </span>
                            </div>

                            <div className="grid grid-cols-5 gap-1 text-center">
                              {STAGES.map(st => (
                                <div
                                  key={st.key}
                                  className="p-1.5 rounded-lg flex flex-col items-center justify-center"
                                  style={{ background: 'var(--color-surface-2)' }}
                                >
                                  <span className="text-xs">{st.icon}</span>
                                  <span className="font-mono text-[10px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                                    —
                                  </span>
                                </div>
                              ))}
                            </div>

                            {!isDone && (
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => openConfirm(exp)}
                                  className="flex-1 py-2 rounded-lg text-[11px] font-bold text-white"
                                  style={{ background: 'var(--color-elis-teal)' }}
                                >
                                  ✅ Concluir Rota
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setQrModalExpId(exp.id)}
                                  className="px-3 py-2 rounded-lg text-[11px] font-bold"
                                  style={{
                                    background: 'var(--color-surface-2)',
                                    color: 'var(--color-elis-teal)',
                                    border: '1px solid rgba(0,155,152,0.3)',
                                  }}
                                >
                                  📱 QR
                                </button>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>

                    {/* DESKTOP MATRIX (>= 768px) */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-white/5">
                            <th className="text-left p-4 text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-muted)' }}>
                              Cliente / Carga Real
                            </th>
                            {STAGES.map(s => (
                              <th key={s.key} className="text-center p-3 text-xs font-bold uppercase tracking-wider" style={{ color: s.color }}>
                                {s.icon} {s.label}
                              </th>
                            ))}
                            <th className="text-center p-4 text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-muted)' }}>
                              Status / Ação
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {expedicoes.map((exp, i) => {
                            const isDone = exp.status === 'concluido'
                            const stMeta = STATUS_META[exp.status] || STATUS_META.pendente
                            return (
                              <tr
                                key={exp.id}
                                className="border-b border-white/5 hover:bg-white/2 transition-colors"
                                style={{ background: i % 2 === 0 ? 'rgba(255,255,255,0.01)' : 'transparent' }}
                              >
                                <td className="p-4">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedClient(exp.cliente)}
                                    className="font-bold text-left hover:underline transition-colors"
                                    style={{ color: 'var(--color-text-primary)' }}
                                  >
                                    {exp.cliente}
                                  </button>
                                  <p className="text-[10px] font-mono mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                                    Janela {exp.horario_planejado?.slice(0, 5)} • {(exp.peso_previsto_kg || 0).toLocaleString('pt-BR')} kg • {exp.planta || 'CNN'}
                                  </p>
                                </td>

                                {STAGES.map(stage => (
                                  <td key={stage.key} className="p-2 text-center">
                                    <div
                                      className="inline-flex flex-col items-center px-2.5 py-1.5 rounded-xl"
                                      style={{ background: 'var(--color-surface-2)' }}
                                      title="Sem fonte RFID configurada no Supabase"
                                    >
                                      <span className="font-mono text-xs font-bold" style={{ color: 'var(--color-text-muted)' }}>
                                        —
                                      </span>
                                      <span className="text-[9px]" style={{ color: 'var(--color-text-muted)' }}>
                                        indisp.
                                      </span>
                                    </div>
                                  </td>
                                ))}

                                <td className="p-4 text-center">
                                  <div className="flex flex-col items-center gap-1.5">
                                    <span
                                      className="text-[10px] font-bold px-2.5 py-0.5 rounded-full whitespace-nowrap"
                                      style={{ background: stMeta.bg, color: stMeta.color }}
                                    >
                                      {stMeta.label}
                                    </span>
                                    {!isDone && (
                                      <div className="flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => openConfirm(exp)}
                                          className="text-[10px] px-2.5 py-1 rounded-lg font-bold text-white whitespace-nowrap"
                                          style={{ background: 'var(--color-elis-teal)' }}
                                        >
                                          ✅ Concluir
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setQrModalExpId(exp.id)}
                                          className="text-[10px] px-2 py-1 rounded-lg font-bold"
                                          style={{
                                            background: 'var(--color-surface-2)',
                                            color: 'var(--color-elis-teal)',
                                            border: '1px solid rgba(0,155,152,0.3)',
                                          }}
                                          title="QR Code App Motorista"
                                        >
                                          📱
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </>
      )}

      <ConfirmConcluirModal
        target={confirmTarget}
        entradaPlantaKg={resumo.entrada_total}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={handleConfirmConcluir}
      />

      {qrModalExpId !== null && (
        <QRCodeModal
          onClose={() => setQrModalExpId(null)}
          expedicoes={expedicoes}
          selectedDate={selectedDate}
          initialExpId={qrModalExpId}
        />
      )}

      {selectedClient && (
        <ClientModal clienteNome={selectedClient} onClose={() => setSelectedClient(null)} />
      )}
    </div>
  )
}
