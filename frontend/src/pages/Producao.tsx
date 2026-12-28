import { useState } from 'react'
import { useProducao, useExpedicao } from '../hooks/useData'
import { formatCanonicalEfficiency } from '../lib/requestGuard'
import DatePicker from '../components/DatePicker'
import FilterBar, { FilterConfig } from '../components/FilterBar'
import KPIDetailModal from '../components/KPIDetailModal'
import type { ModalVariant } from '../components/KPIDetailModal'
import IngestionModal from '../components/IngestionModal'
import ClientModal from '../components/ClientModal'
import {
  OperationalDataQualityBanner,
  OperationalErrorAlert,
  OperationalSkeleton,
  OperationalSyncBanner,
} from '../components/OperationalLoader'
import { exportToExcel } from '../lib/exportUtils'
import { useToast } from '../contexts/ToastContext'
import { useOperational } from '../contexts/OperationalContext'

export default function Producao() {
  const { selectedDate, setSelectedDate, selectedPlant, selectedPlantFilter } = useOperational()
  const {
    resumo,
    porCliente,
    qualidadeDados,
    loading: loadingProd,
    refreshing: refreshingProd,
    error: errorProd,
    refetch: refetchProd,
  } = useProducao(selectedDate, selectedPlantFilter)
  const {
    expedicoes,
    stats,
    loading: loadingExp,
    refreshing: refreshingExp,
    error: errorExp,
    refetch: refetchExp,
  } = useExpedicao(selectedDate, selectedPlantFilter)
  const [activeModal, setActiveModal] = useState<ModalVariant | null>(null)
  const [metaFilter, setMetaFilter] = useState('todos')
  const [showIngestion, setShowIngestion] = useState(false)
  const [selectedClient, setSelectedClient] = useState<string | null>(null)
  const toast = useToast()

  const isLoading = loadingProd || loadingExp
  const isRefreshing = refreshingProd || refreshingExp
  const loadError = errorProd || errorExp

  const filterConfigs: FilterConfig[] = [
    {
      key: 'meta',
      label: 'Eficiência',
      value: metaFilter,
      onChange: setMetaFilter,
      options: [
        { value: 'todos', label: 'Todos os Contratos' },
        { value: 'ok', label: 'Atingiu a Meta (≥ 94%)' },
        { value: 'abaixo', label: 'Abaixo da Meta (< 94%)' },
      ],
    },
  ]

  const filteredClientes = [...porCliente].filter(c => {
    if (metaFilter === 'ok') return c.eficiencia >= 94
    if (metaFilter === 'abaixo') return c.eficiencia < 94
    return true
  })

  const hasEf = resumo.eficiencia_disponivel && resumo.eficiencia_pct !== null
  const efNum = hasEf ? (resumo.eficiencia_pct as number) : 0
  const efLabel = formatCanonicalEfficiency(resumo.eficiencia_pct, resumo.eficiencia_disponivel)
  const efColor = !hasEf
    ? 'var(--color-text-muted)'
    : efNum >= 94
    ? 'var(--color-verde-sustentavel)'
    : 'var(--color-status-danger)'
  const efBg = !hasEf
    ? 'var(--color-surface-1)'
    : efNum >= 94
    ? 'rgba(52,211,153,0.06)'
    : 'rgba(239,68,68,0.06)'

  return (
    <div className="space-y-4 sm:space-y-6" style={{ animation: 'var(--animate-in)' }} id="producao-view">
      {/* Header */}
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-bold m-0 leading-snug" style={{ color: 'var(--color-text-primary)' }}>
              Eficiência da Produção
            </h1>
            <p className="text-[11px] sm:text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
              {selectedPlant.name} ({selectedPlant.uf}) • Fonte canônica (Saída real ÷ Entrada real)
            </p>
          </div>
          <div className="shrink-0">
            <DatePicker value={selectedDate} onChange={setSelectedDate} placeholder="Hoje" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowIngestion(true)}
            className="flex-1 sm:flex-initial justify-center px-3.5 py-2 rounded-lg text-xs font-bold transition-transform hover:scale-105 flex items-center gap-1.5 whitespace-nowrap"
            style={{
              background: 'var(--color-surface-2)',
              color: 'var(--color-elis-teal)',
              border: '1px solid rgba(0, 155, 152, 0.3)',
            }}
          >
            📥 Importar Pesagem (.xlsx)
          </button>

          <button
            type="button"
            onClick={() => {
              exportToExcel(
                filteredClientes.map(c => ({
                  Cliente: c.cliente,
                  Status: c.status,
                  Peso_Previsto_kg: c.peso_previsto,
                  Peso_Expedido_kg: c.peso_expedido,
                  Eficiencia_pct: c.eficiencia,
                  Horario_Planejado: c.horario_planejado?.slice(0, 5),
                })),
                `eficiencia_producao_${selectedDate || 'hoje'}.xlsx`,
                'Producao'
              )
              toast.info('Relatório exportado', 'Dados de produção por cliente salvos em .xlsx.')
            }}
            className="px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap"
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

      <OperationalSyncBanner loading={isLoading} refreshing={isRefreshing} moduleName="a Eficiência da Produção" />

      <OperationalErrorAlert
        error={loadError}
        contextLabel="a produção"
        onRetry={() => {
          refetchProd()
          refetchExp()
        }}
      />

      {isLoading ? (
        <OperationalSkeleton kpiCount={3} />
      ) : (
        <>
          <OperationalDataQualityBanner qualidade={qualidadeDados} />

          {/* Main KPI Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
            <ProdCard
              icon="📥"
              label="Peso Recebido (Entrada Real)"
              value={`${resumo.entrada_total.toLocaleString('pt-BR')} kg`}
              sub={`${(resumo.entrada_total / 1000).toFixed(1)}t em producao_diaria`}
              color="var(--color-status-info)"
              onClick={() => setActiveModal('total')}
            />
            <ProdCard
              icon="📤"
              label="Peso Expedido (Saída Real)"
              value={`${resumo.saida_total.toLocaleString('pt-BR')} kg`}
              sub={`${stats.concluidos} de ${stats.total} cargas liberadas`}
              color="var(--color-elis-teal)"
              onClick={() => setActiveModal('expedidos')}
            />
            <ProdCard
              icon="⚡"
              label="Eficiência da Planta"
              value={efLabel}
              sub={
                !hasEf
                  ? 'Aguardando apontamento real de entrada'
                  : efNum >= 94
                  ? '🟢 Meta corporativa ≥ 94% atingida!'
                  : `🔴 Abaixo da meta (94%)`
              }
              color={efColor}
              highlight
              onClick={() => setActiveModal('eficiencia')}
            />
          </div>

          {/* Progress Bar */}
          <div className="card-glass p-4 sm:p-6" style={{ background: efBg }}>
            <div className="flex flex-wrap items-center justify-between mb-3 gap-2">
              <h3 className="text-xs sm:text-sm font-semibold m-0" style={{ color: 'var(--color-text-secondary)' }}>
                Rendimento Global ({selectedPlant.name})
              </h3>
              <span
                className="text-xs font-mono px-2.5 py-1 rounded font-bold shrink-0"
                style={{ background: 'var(--color-surface-3)', color: efColor }}
              >
                {efLabel} / Meta ≥ 94%
              </span>
            </div>

            <div className="progress-track relative" style={{ height: '32px' }}>
              {hasEf && (
                <div
                  className={`progress-fill ${efNum >= 94 ? 'meta-ok' : ''}`}
                  style={{
                    width: `${Math.min(100, Math.max(4, efNum))}%`,
                    background: efNum >= 94 ? undefined : efColor,
                    fontSize: '0.85rem',
                    height: '100%',
                    borderRadius: '16px',
                  }}
                >
                  {efNum >= 22 ? efLabel : ''}
                </div>
              )}

              <div
                className="absolute top-0 bottom-0 flex flex-col justify-center transition-all"
                style={{ left: '94%', zIndex: 10 }}
                title="Meta: 94%"
              >
                <div className="h-[120%] w-[3px] absolute -top-[10%] bg-yellow-400 shadow-[0_0_10px_rgba(250,204,21,0.8)] rounded-full" />
              </div>
            </div>

            <div className="flex justify-between mt-2 text-[10px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
              <span>0%</span>
              <span>25%</span>
              <span>50%</span>
              <span>75%</span>
              <span style={{ color: '#FACC15', fontWeight: 700 }}>94%</span>
              <span>100%</span>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3 sm:gap-5 text-xs" style={{ color: 'var(--color-text-muted)' }}>
              <span>
                📦 Saldo em Planta:{' '}
                <strong style={{ color: 'var(--color-status-warning)' }}>
                  {resumo.pendente.toLocaleString('pt-BR')} kg
                </strong>
              </span>
              {resumo.debito_d1_kg > 0 && (
                <span>
                  📉 Passivo D-1 (estimativa):{' '}
                  <strong className="text-red-400">
                    {resumo.debito_d1_kg.toLocaleString('pt-BR')} kg (~{resumo.debito_d1_pcs.toLocaleString('pt-BR')} pçs est.)
                  </strong>
                </span>
              )}
            </div>
          </div>

          {/* Per-client Efficiency */}
          <div className="card-glass overflow-hidden">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-3.5 sm:p-4 border-b border-white/5 gap-3">
              <h3 className="text-sm font-semibold m-0" style={{ color: 'var(--color-text-secondary)' }}>
                📊 Eficiência Granular por Carga ({filteredClientes.length})
              </h3>
              <FilterBar filters={filterConfigs} />
            </div>

            {/* MOBILE CARD VIEW (< 768px) */}
            <div className="md:hidden divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {filteredClientes.length === 0 ? (
                <div className="text-center py-8 text-xs px-4" style={{ color: 'var(--color-text-muted)' }}>
                  Nenhum contrato real encontrado para a data e filtros selecionados.
                </div>
              ) : (
                filteredClientes.map((c, i) => {
                  const ef = Number(c.eficiencia) || 0
                  const efClr =
                    ef >= 94
                      ? 'var(--color-verde-sustentavel)'
                      : ef > 0
                      ? 'var(--color-status-danger)'
                      : 'var(--color-text-muted)'
                  const dotClass =
                    c.status === 'concluido'
                      ? 'done'
                      : c.status === 'atrasado'
                      ? 'danger'
                      : c.status === 'proximo'
                      ? 'warning'
                      : 'ok'

                  return (
                    <div key={c.id || i} className="p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`status-dot ${dotClass}`} />
                          <button
                            type="button"
                            onClick={() => setSelectedClient(c.cliente)}
                            className="font-bold text-sm hover:underline text-left truncate"
                            style={{ color: 'var(--color-text-primary)' }}
                          >
                            {c.cliente}
                          </button>
                        </div>
                        <span className="font-mono text-sm font-extrabold shrink-0" style={{ color: efClr }}>
                          {ef.toFixed(1)}%
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl text-xs" style={{ background: 'var(--color-surface-2)' }}>
                        <div>
                          <span className="text-[10px] uppercase block" style={{ color: 'var(--color-text-muted)' }}>Previsto</span>
                          <strong className="font-mono">{c.peso_previsto.toLocaleString('pt-BR')} kg</strong>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase block" style={{ color: 'var(--color-text-muted)' }}>Expedido</span>
                          <strong className="font-mono">{c.peso_expedido.toLocaleString('pt-BR')} kg</strong>
                        </div>
                      </div>

                      <div className="progress-track" style={{ height: '10px' }}>
                        <div
                          className={`progress-fill ${ef >= 94 ? 'meta-ok' : ''}`}
                          style={{ width: `${Math.min(100, ef)}%`, height: '100%', borderRadius: '6px' }}
                        />
                      </div>
                    </div>
                  )
                })
              )}
            </div>

            {/* DESKTOP TABLE VIEW (>= 768px) */}
            <div className="hidden md:block overflow-auto" style={{ maxHeight: '50vh' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Status</th>
                    <th>Cliente</th>
                    <th>Prev. (kg)</th>
                    <th>Exp. (kg)</th>
                    <th>Eficiência</th>
                    <th>Progresso</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredClientes.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-8" style={{ color: 'var(--color-text-muted)' }}>
                        Nenhum contrato real encontrado para a data e filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    filteredClientes.map((c, i) => {
                      const ef = Number(c.eficiencia) || 0
                      const efClr =
                        ef >= 94
                          ? 'var(--color-verde-sustentavel)'
                          : ef > 0
                          ? 'var(--color-status-danger)'
                          : 'var(--color-text-muted)'
                      return (
                        <tr key={c.id || i}>
                          <td>
                            <span
                              className={`status-dot ${
                                c.status === 'concluido'
                                  ? 'done'
                                  : c.status === 'atrasado'
                                  ? 'danger'
                                  : c.status === 'proximo'
                                  ? 'warning'
                                  : 'ok'
                              }`}
                            />
                          </td>
                          <td className="font-medium">
                            <button
                              type="button"
                              onClick={() => setSelectedClient(c.cliente)}
                              className="font-bold hover:underline text-left"
                              style={{ color: 'var(--color-text-primary)' }}
                            >
                              {c.cliente}
                            </button>
                          </td>
                          <td className="font-mono">{c.peso_previsto.toLocaleString('pt-BR')}</td>
                          <td className="font-mono">{c.peso_expedido.toLocaleString('pt-BR')}</td>
                          <td>
                            <span className="font-mono font-bold" style={{ color: efClr }}>
                              {ef.toFixed(1)}%
                            </span>
                          </td>
                          <td style={{ minWidth: '120px' }}>
                            <div className="progress-track" style={{ height: '14px' }}>
                              <div
                                className={`progress-fill ${ef >= 94 ? 'meta-ok' : ''}`}
                                style={{ width: `${Math.min(100, ef)}%`, height: '100%', borderRadius: '8px' }}
                              />
                            </div>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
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

      {showIngestion && <IngestionModal onClose={() => setShowIngestion(false)} />}
      {selectedClient && <ClientModal clienteNome={selectedClient} onClose={() => setSelectedClient(null)} />}
    </div>
  )
}

function ProdCard({
  icon,
  label,
  value,
  sub,
  color,
  highlight,
  onClick,
}: {
  icon: string
  label: string
  value: string
  sub: string
  color: string
  highlight?: boolean
  onClick?: () => void
}) {
  return (
    <div
      className="kpi-card"
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={e => e.key === 'Enter' && onClick?.()}
      style={{
        background: highlight ? `linear-gradient(135deg, var(--color-surface-2), ${color}10)` : undefined,
        borderColor: highlight ? `${color}30` : undefined,
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      <div className="flex items-center gap-2 mb-1.5">
        <span className="text-lg">{icon}</span>
        <span className="text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
          {label}
        </span>
      </div>
      <p className="font-mono text-2xl font-bold" style={{ color }}>
        {value}
      </p>
      <p className="text-xs mt-1" style={{ color: 'var(--color-text-muted)' }}>
        {sub}
      </p>
    </div>
  )
}
