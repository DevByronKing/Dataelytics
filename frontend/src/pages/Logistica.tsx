import { useState } from 'react'
import { Link } from 'react-router-dom'
import DatePicker from '../components/DatePicker'
import GanttTimeline from '../components/GanttTimeline'
import ClientModal from '../components/ClientModal'
import ConfirmConcluirModal, { type ConfirmConcluirTarget } from '../components/ConfirmConcluirModal'
import KPIDetailModal, { type ModalVariant } from '../components/KPIDetailModal'
import QRCodeModal from '../components/QRCodeModal'
import {
  OperationalDataQualityBanner,
  OperationalErrorAlert,
  OperationalSkeleton,
  OperationalSyncBanner,
} from '../components/OperationalLoader'
import { useOperational } from '../contexts/OperationalContext'
import { useToast } from '../contexts/ToastContext'
import { useExpedicao, useProducao, type Expedicao } from '../hooks/useData'

const FLEET_REFERENCE_ROSTER = [
  { id: 'FROTA-01', perfil: 'Toco / Hospitalar', statusRef: 'sem_telemetria' },
  { id: 'FROTA-02', perfil: 'Baú / Regional', statusRef: 'sem_telemetria' },
  { id: 'FROTA-03', perfil: 'VUC / Rápido', statusRef: 'sem_telemetria' },
  { id: 'FROTA-04', perfil: 'Toco / Hotelaria', statusRef: 'sem_telemetria' },
  { id: 'FROTA-05', perfil: 'Reserva / Manutenção', statusRef: 'sem_telemetria' },
]

function parseObsTag(obs: string | null | undefined, prefix: string): string | null {
  if (!obs) return null
  const idx = obs.indexOf(prefix)
  if (idx === -1) return null
  const end = obs.indexOf(']', idx)
  if (end === -1) return null
  return obs.slice(idx + 1, end)
}

export default function Logistica() {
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
    porCliente,
    qualidadeDados,
    loading: loadingProd,
    refreshing: refreshingProd,
    error: errorProd,
    refetch: refetchProd,
  } = useProducao(selectedDate, selectedPlantFilter)
  const toast = useToast()

  const [activeModal, setActiveModal] = useState<ModalVariant | null>(null)
  const [selectedClient, setSelectedClient] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<'list' | 'gantt'>('list')
  const [statusFiltro, setStatusFiltro] = useState<string>('todos')
  const [confirmTarget, setConfirmTarget] = useState<ConfirmConcluirTarget | null>(null)
  const [qrModalExpId, setQrModalExpId] = useState<string | null>(null)

  const isLoading = loadingExp || loadingProd
  const isRefreshing = refreshingExp || refreshingProd
  const loadError = errorExp || errorProd

  const filteredLoads = expedicoes.filter(e => statusFiltro === 'todos' || e.status === statusFiltro)

  const slaLabel =
    stats.sla_dia_pct !== null && stats.sla_dia_pct !== undefined
      ? `${stats.sla_dia_pct.toFixed(1)}%`
      : 'Sem dados'

  const handleConfirmConcluir = async (id: string, pesoConfirmado: number) => {
    const cliente = confirmTarget?.cliente || 'Contrato'
    try {
      const res = await concluir(id, pesoConfirmado)
      setConfirmTarget(null)
      if (res?.already_concluded) {
        toast.info(`Carga de ${cliente} já concluída`, 'Nenhuma saída duplicada foi registrada.')
      } else {
        toast.success(
          `Entrega de ${cliente} concluída!`,
          `${pesoConfirmado.toLocaleString('pt-BR')} kg sincronizados com Dashboard e Produção.`
        )
      }
    } catch (e) {
      toast.error('Falha ao concluir rota', e instanceof Error ? e.message : 'Verifique sua permissão.')
    }
  }

  const openConfirm = (exp: Expedicao) => {
    setConfirmTarget({
      id: exp.id,
      cliente: exp.cliente,
      horario_planejado: exp.horario_planejado,
      peso_previsto_kg: exp.peso_previsto_kg,
      origemLabel: 'Controle Logístico & Frota',
    })
  }

  // Vincular registros reais de check-in / baixa mobile à frota quando presentes em observacoes
  const checkinsReais = expedicoes.filter(e => e.observacoes?.includes('[CHECKIN_DOCA')).length
  const baixasMobileReais = expedicoes.filter(e => e.observacoes?.includes('[BAIXA_MOBILE')).length

  return (
    <div className="space-y-4 sm:space-y-6" style={{ animation: 'var(--animate-in)' }}>
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 mb-1">
        <div>
          <h1 className="text-lg sm:text-xl font-bold m-0" style={{ color: 'var(--color-text-primary)' }}>
            Controle Logístico & Malha de Frota
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
            {selectedPlant.name} ({selectedPlant.uf}) • Frota, timeline Gantt, cargas reais e QR Code do motorista
          </p>
        </div>

        <div className="w-full lg:w-auto flex flex-wrap items-center gap-2">
          <DatePicker value={selectedDate} onChange={setSelectedDate} placeholder="Hoje" />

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

          <Link
            to={selectedDate ? `/motorista?date=${encodeURIComponent(selectedDate)}` : '/motorista'}
            className="px-3 py-2 rounded-lg text-xs font-bold no-underline flex items-center gap-1.5 whitespace-nowrap"
            style={{
              background: 'var(--color-surface-2)',
              color: 'var(--color-text-primary)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            📲 App Motorista
          </Link>

          <select
            className="flex-1 sm:flex-initial text-xs px-3 py-2 rounded-lg outline-none"
            style={{
              background: 'var(--color-surface-2)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--color-text-primary)',
            }}
            value={statusFiltro}
            onChange={e => setStatusFiltro(e.target.value)}
          >
            <option value="todos">Todos os Status</option>
            <option value="atrasado">🔴 Atrasados</option>
            <option value="proximo">🟡 Próximos (≤30m)</option>
            <option value="no_prazo">🟢 No Prazo</option>
            <option value="concluido">✅ Concluídos</option>
          </select>

          <div className="flex rounded-lg p-1" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className="px-3 py-1.5 text-xs font-bold rounded-md transition-all whitespace-nowrap"
              style={{
                background: viewMode === 'list' ? 'var(--color-elis-teal)' : 'transparent',
                color: viewMode === 'list' ? '#fff' : 'var(--color-text-muted)',
              }}
            >
              📋 Frota
            </button>
            <button
              type="button"
              onClick={() => setViewMode('gantt')}
              className="px-3 py-1.5 text-xs font-bold rounded-md transition-all whitespace-nowrap"
              style={{
                background: viewMode === 'gantt' ? 'var(--color-elis-teal)' : 'transparent',
                color: viewMode === 'gantt' ? '#fff' : 'var(--color-text-muted)',
              }}
            >
              📊 Gantt
            </button>
          </div>
        </div>
      </div>

      <OperationalSyncBanner loading={isLoading} refreshing={isRefreshing} moduleName="Logística & Frota" />

      <OperationalErrorAlert
        error={loadError}
        contextLabel="a logística / expedição"
        onRetry={() => {
          refetchExp()
          refetchProd()
        }}
      />

      {isLoading ? (
        <OperationalSkeleton kpiCount={4} />
      ) : (
        <>
          <OperationalDataQualityBanner qualidade={qualidadeDados} />

          {/* Real KPIs from canonical API */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <LogisticaKPICard
              title="SLA do Dia"
              value={slaLabel}
              icon="🚚"
              accent={
                stats.sla_dia_pct === null || stats.sla_dia_pct === undefined
                  ? 'var(--color-text-muted)'
                  : stats.sla_dia_pct >= 94
                  ? 'var(--color-status-ok)'
                  : 'var(--color-status-danger)'
              }
              onClick={() => setActiveModal('total')}
            />
            <LogisticaKPICard
              title="Atrasos / Desvios"
              value={stats.atrasados}
              icon="⚠️"
              accent="var(--color-status-danger)"
              onClick={() => setActiveModal('atrasados')}
            />
            <LogisticaKPICard
              title="Cargas Concluídas"
              value={`${stats.concluidos}/${stats.total}`}
              icon="✅"
              accent="var(--color-elis-teal)"
              onClick={() => setActiveModal('expedidos')}
            />
            <LogisticaKPICard
              title="Pendentes / Doca"
              value={stats.pendentes}
              icon="📍"
              accent="var(--color-status-warning)"
              onClick={() => setActiveModal('andamento')}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
            <div className="lg:col-span-2 flex flex-col gap-4 min-w-0">
              {viewMode === 'list' ? (
                <>
                  {/* Cargas reais integradas */}
                  <div className="card-glass p-4 sm:p-6 rounded-xl">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                      <div>
                        <h3 className="font-bold text-sm sm:text-base m-0" style={{ color: 'var(--color-text-primary)' }}>
                          Cargas Reais & Despacho Last-Mile ({filteredLoads.length})
                        </h3>
                        <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                          Sincronizado diretamente com <code className="font-mono">expedicao_diaria</code>
                        </p>
                      </div>
                    </div>

                    {filteredLoads.length === 0 ? (
                      <div
                        className="p-6 rounded-xl text-center text-xs"
                        style={{ background: 'var(--color-surface-2)', color: 'var(--color-text-muted)' }}
                      >
                        Nenhuma carga real encontrada para a data, planta e filtro selecionados.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filteredLoads.map(exp => {
                          const isDone = exp.status === 'concluido'
                          const isLate = exp.status === 'atrasado'
                          const isProx = exp.status === 'proximo'
                          const clr = isDone ? '#10b981' : isLate ? '#ef4444' : isProx ? '#f59e0b' : '#009B98'
                          const lbl = isDone ? 'Concluída' : isLate ? 'Atrasada' : isProx ? 'Próxima' : 'No Prazo'
                          const checkinTag = parseObsTag(exp.observacoes, '[CHECKIN_DOCA')
                          const baixaTag = parseObsTag(exp.observacoes, '[BAIXA_MOBILE')

                          return (
                            <div
                              key={exp.id}
                              className="p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                              style={{
                                background: 'var(--color-surface-2)',
                                border: '1px solid var(--border-subtle)',
                                borderLeft: `4px solid ${clr}`,
                              }}
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedClient(exp.cliente)}
                                    className="font-bold text-sm hover:underline text-left"
                                    style={{ color: 'var(--color-text-primary)' }}
                                  >
                                    {exp.cliente}
                                  </button>
                                  <span
                                    className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                                    style={{ background: `${clr}22`, color: clr }}
                                  >
                                    {lbl}
                                  </span>
                                </div>
                                <p className="text-[11px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
                                  Prev: {exp.horario_planejado?.slice(0, 5)}
                                  {exp.horario_real ? ` • Real: ${exp.horario_real.slice(0, 5)}` : ''}
                                  {' • '}{(exp.peso_previsto_kg || 0).toLocaleString('pt-BR')} kg • {exp.planta || 'CNN'}
                                </p>
                                {(checkinTag || baixaTag) && (
                                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                                    {checkinTag && (
                                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-teal-500/15 text-teal-400">
                                        📍 {checkinTag}
                                      </span>
                                    )}
                                    {baixaTag && (
                                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                                        ✅ {baixaTag}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setQrModalExpId(exp.id)}
                                  className="px-3 py-2 rounded-lg text-xs font-bold"
                                  style={{
                                    background: 'var(--color-surface-3)',
                                    color: 'var(--color-elis-teal)',
                                    border: '1px solid rgba(0,155,152,0.3)',
                                  }}
                                >
                                  📱 QR
                                </button>
                                {!isDone && (
                                  <button
                                    type="button"
                                    onClick={() => openConfirm(exp)}
                                    className="px-3 py-2 rounded-lg text-xs font-bold text-white"
                                    style={{ background: 'var(--color-elis-teal)' }}
                                  >
                                    ✅ Concluir
                                  </button>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  {/* Frota preservada (com aviso honesto sobre ausência de GPS/km no Supabase) */}
                  <div className="card-glass p-4 sm:p-6 rounded-xl">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <h3 className="font-bold text-sm sm:text-base m-0" style={{ color: 'var(--color-text-primary)' }}>
                        Malha de Frota (Referência)
                      </h3>
                      <span
                        className="text-[10px] font-mono px-2 py-0.5 rounded-full font-bold"
                        style={{ background: 'rgba(245,158,11,0.14)', color: '#f59e0b' }}
                      >
                        GPS / km indisponível no Supabase
                      </span>
                    </div>
                    <p className="text-[11px] mb-3" style={{ color: 'var(--color-text-muted)' }}>
                      Nenhuma tabela de telemetria GPS ou hodômetro está configurada no banco atual. Distâncias (km) e posições em tempo real não são simuladas.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {FLEET_REFERENCE_ROSTER.map(v => {
                        const relatedLoads = expedicoes.filter(e =>
                          (e.observacoes || '').toUpperCase().includes(v.id)
                        )
                        return (
                          <div
                            key={v.id}
                            className="p-3 rounded-xl flex items-center justify-between gap-2"
                            style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-xs m-0" style={{ color: 'var(--color-text-primary)' }}>
                                🚛 {v.id}
                              </p>
                              <p className="text-[10px] truncate" style={{ color: 'var(--color-text-muted)' }}>
                                {v.perfil}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="text-[10px] font-mono font-bold" style={{ color: relatedLoads.length > 0 ? 'var(--color-elis-teal)' : 'var(--color-text-muted)' }}>
                                {relatedLoads.length > 0 ? `${relatedLoads.length} carga(s) vinculada(s)` : 'GPS: —'}
                              </p>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </>
              ) : (
                <GanttTimeline expedicoes={filteredLoads} />
              )}
            </div>

            {/* Side Panel — Indicadores de Malha */}
            <div className="card-glass p-4 sm:p-6 rounded-xl flex flex-col gap-4 sm:gap-5">
              <h3 className="font-bold text-sm sm:text-base m-0" style={{ color: 'var(--color-text-primary)' }}>
                Indicadores de Malha
              </h3>

              <div className="p-4 rounded-xl" style={{ background: 'var(--color-surface-2)' }}>
                <p className="text-xs font-medium mb-1" style={{ color: 'var(--color-text-muted)' }}>
                  OTD das Entregas Concluídas
                </p>
                <p className="text-2xl font-bold font-mono" style={{ color: 'var(--color-text-primary)' }}>
                  {stats.otd_entregas_pct !== null && stats.otd_entregas_pct !== undefined
                    ? `${stats.otd_entregas_pct.toFixed(1)}%`
                    : 'Sem dados'}
                </p>
                <p className="text-[11px] mt-1" style={{ color: 'var(--color-text-muted)' }}>
                  {stats.concluidos > 0
                    ? `${stats.concluidos_no_prazo ?? 0} de ${stats.concluidos} concluída(s) até o horário planejado`
                    : 'Nenhuma carga concluída no período'}
                </p>
              </div>

              <div className="p-4 rounded-xl" style={{ background: 'var(--color-surface-2)' }}>
                <p className="text-xs font-medium mb-2.5" style={{ color: 'var(--color-text-muted)' }}>
                  Eventos Last-Mile Registrados
                </p>
                <ul className="space-y-2 text-xs m-0 p-0 list-none">
                  <li className="flex justify-between">
                    <span>Check-ins na doca (App)</span>
                    <span className="font-mono font-bold">{checkinsReais}</span>
                  </li>
                  <li className="flex justify-between">
                    <span>Baixas via App Motorista</span>
                    <span className="font-mono font-bold">{baixasMobileReais}</span>
                  </li>
                  <li className="flex justify-between">
                    <span>Km rodados (GPS)</span>
                    <span className="font-mono" style={{ color: 'var(--color-text-muted)' }}>Indisponível</span>
                  </li>
                </ul>
              </div>

              <div
                className="mt-auto p-4 rounded-xl"
                style={{
                  background: 'rgba(0,155,152,0.08)',
                  border: '1px solid rgba(0,155,152,0.25)',
                }}
              >
                <p className="text-xs font-bold mb-1" style={{ color: 'var(--color-elis-teal)' }}>
                  📲 Check-in Last-Mile Integrado
                </p>
                <p className="text-[11px] leading-relaxed mb-3" style={{ color: 'var(--color-text-secondary)' }}>
                  Gere o QR Code de qualquer carga real para o motorista abrir direto no celular, registrar chegada e dar baixa definitiva no banco.
                </p>
                <button
                  type="button"
                  onClick={() => setQrModalExpId('')}
                  className="w-full py-2.5 rounded-lg text-xs font-bold text-white"
                  style={{ background: 'var(--color-elis-teal)' }}
                >
                  📱 Gerar QR Code da Carga
                </button>
              </div>
            </div>
          </div>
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

      {selectedClient && <ClientModal clienteNome={selectedClient} onClose={() => setSelectedClient(null)} />}
    </div>
  )
}

function LogisticaKPICard({
  title,
  value,
  icon,
  accent,
  onClick,
}: {
  title: string
  value: string | number
  icon: string
  accent?: string
  onClick?: () => void
}) {
  return (
    <div
      className="card-glass p-3.5 sm:p-5 rounded-xl flex items-center justify-between gap-2 kpi-card"
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={e => e.key === 'Enter' && onClick?.()}
    >
      <div className="min-w-0">
        <p className="text-[11px] sm:text-xs font-medium mb-1 leading-tight" style={{ color: 'var(--color-text-muted)' }}>
          {title}
        </p>
        <p className="text-xl sm:text-2xl font-bold font-mono" style={{ color: accent || 'var(--color-text-primary)' }}>
          {value}
        </p>
        {onClick && (
          <span className="text-[10px] mt-1.5 sm:mt-2 block" style={{ color: 'var(--color-text-muted)', opacity: 0.65 }}>
            Toque para detalhes
          </span>
        )}
      </div>
      <div className="text-2xl sm:text-3xl opacity-80 shrink-0">{icon}</div>
    </div>
  )
}
