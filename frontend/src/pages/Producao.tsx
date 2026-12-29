import { useState } from 'react'
import { useProducao, useExpedicao } from '../hooks/useData'
import { formatCanonicalEfficiency } from '../lib/requestGuard'
import DatePicker from '../components/DatePicker'
import FilterBar, { FilterConfig } from '../components/FilterBar'
import KPIDetailModal from '../components/KPIDetailModal'
import type { ModalVariant } from '../components/KPIDetailModal'
import ClientModal from '../components/ClientModal'
import {
  OperationalDataQualityBanner,
  OperationalErrorAlert,
  OperationalSkeleton,
  OperationalSyncBanner,
} from '../components/OperationalLoader'
import { useOmnichannel } from '../components/NotificationPreviewModal'
import { exportToExcel } from '../lib/exportUtils'
import { useToast } from '../contexts/ToastContext'
import { useOperational } from '../contexts/OperationalContext'
import { useLanguage } from '../i18n/LanguageContext'

export default function Producao() {
  const { t, locale } = useLanguage()
  const { selectedDate, setSelectedDate, selectedPlant, selectedPlantFilter } = useOperational()
  const { openComposer } = useOmnichannel()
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
  const [selectedClient, setSelectedClient] = useState<string | null>(null)
  const toast = useToast()

  const isLoading = loadingProd || loadingExp
  const isRefreshing = refreshingProd || refreshingExp
  const loadError = errorProd || errorExp

  const filterConfigs: FilterConfig[] = [
    {
      key: 'meta',
      label: t('prod.efficiency'),
      value: metaFilter,
      onChange: setMetaFilter,
      options: [
        { value: 'todos', label: t('common.all') },
        { value: 'ok', label: `${t('prod.goalMet')} (≥ 94%)` },
        { value: 'abaixo', label: t('prod.belowGoal') },
      ],
    },
  ]

  const filteredClientes = [...porCliente].filter(c => {
    if (metaFilter === 'ok') return c.eficiencia !== null && c.eficiencia >= 94
    if (metaFilter === 'abaixo') return c.eficiencia !== null && c.eficiencia < 94
    return true
  })

  const hasEf = resumo.eficiencia_disponivel && resumo.eficiencia_pct !== null
  const efNum = hasEf ? (resumo.eficiencia_pct as number) : 0
  const efficiencyScale = Math.max(100, Math.ceil(efNum / 10) * 10)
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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-bold m-0 leading-snug" style={{ color: 'var(--color-text-primary)' }}>
              {t('prod.title')}
            </h1>
            <p className="text-[11px] sm:text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
              {selectedPlant.name} ({selectedPlant.uf}) • {t('prod.headerSub')}
            </p>
          </div>
          <div className="shrink-0">
            <DatePicker value={selectedDate} onChange={setSelectedDate} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              openComposer({
                titulo: `Boletim de Eficiência da Produção — ${selectedPlant.name}`,
                destinatarioGrupo: 'gerencia',
                plantaNome: `${selectedPlant.name} (${selectedPlant.uf})`,
                dataRef: selectedDate || 'Hoje',
                tipo: hasEf && efNum < 94 ? 'atrasado' : 'concluido',
                mensagem:
                  `🏭 *EFICIÊNCIA DA PRODUÇÃO — ${selectedPlant.name.toUpperCase()} (${selectedPlant.uf})*\n` +
                  `📅 *Data de Referência:* ${selectedDate || 'Hoje (BRT)'}\n\n` +
                  `📥 *Peso Recebido (Roupa Suja dos Clientes):* ${resumo.entrada_total.toLocaleString(locale)} kg\n` +
                  `📤 *Peso Expedido (Roupa Limpa Entregue):* ${resumo.saida_total.toLocaleString(locale)} kg\n` +
                  `⏳ *Saldo em Processamento na Planta:* ${resumo.pendente.toLocaleString(locale)} kg\n` +
                  `⚡ *Eficiência Oficial (Limpo ÷ Sujo):* *${efLabel}* (Meta: ≥ 94%)\n\n` +
                  `_Fonte Canônica Unificada — Dataelytics Elis_`,
              })
            }
            className="px-3.5 py-2 rounded-lg text-xs font-bold text-white flex items-center gap-1.5 shadow-md transition-transform hover:scale-105 whitespace-nowrap"
            style={{ background: 'linear-gradient(135deg, #009B98, #059669)' }}
          >
            📣 {t('notif.notifyMgmtBtn')}
          </button>

          <button
            type="button"
            onClick={() => {
              exportToExcel(
                filteredClientes.map(c => ({
                  Cliente: c.cliente,
                  Status: c.status,
                  Peso_Previsto_kg: c.peso_previsto,
                  Recebido_Sujo_kg: c.entrada_real,
                  Expedido_Limpo_kg: c.saida_real,
                  Eficiencia_pct: c.eficiencia,
                  Horario_Planejado: c.horario_planejado?.slice(0, 5),
                })),
                `eficiencia_producao_${selectedDate || 'hoje'}.xlsx`,
                'Producao'
              )
              toast.info(t('prod.reportExported'), t('prod.reportExportedBody'))
            }}
            className="px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap"
            style={{
              background: 'var(--color-surface-2)',
              color: 'var(--color-text-secondary)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            📊 {t('prod.exportXlsx')}
          </button>
        </div>
      </div>

      {/* Explicit Soiled-Input Mass-Balance Framing Banner */}
      <div
        className="rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        style={{
          background: 'linear-gradient(135deg, rgba(0, 155, 152, 0.10), rgba(59, 130, 246, 0.06))',
          border: '1px solid rgba(0, 155, 152, 0.28)',
        }}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="text-lg shrink-0 mt-0.5">🧺</span>
          <div className="min-w-0">
            <p className="text-xs font-bold m-0" style={{ color: 'var(--color-elis-teal)' }}>
              {t('prod.dirtyNoteTitle')}
            </p>
            <p className="text-xs mt-0.5 mb-0 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              {t('prod.dirtyNoteDesc')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold shrink-0">
          <span className="px-2.5 py-1 rounded-lg" style={{ background: 'rgba(59,130,246,0.14)', color: 'var(--color-status-info)' }}>
            📥 Sujo Clientes
          </span>
          <span style={{ color: 'var(--color-text-muted)' }}>→</span>
          <span className="px-2.5 py-1 rounded-lg" style={{ background: 'rgba(0,155,152,0.15)', color: 'var(--color-elis-teal)' }}>
            📤 Limpo Doca
          </span>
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
              label={t('prod.receivedWeight')}
              value={`${resumo.entrada_total.toLocaleString(locale)} kg`}
              sub={`${(resumo.entrada_total / 1000).toFixed(1)}t • ${t('prod.dirtyBadge')}`}
              color="var(--color-status-info)"
              onClick={() => setActiveModal('total')}
            />
            <ProdCard
              icon="📤"
              label={t('prod.shippedWeight')}
              value={`${resumo.saida_total.toLocaleString(locale)} kg`}
              sub={`${stats.concluidos}/${stats.total} cargas • ${t('prod.cleanBadge')}`}
              color="var(--color-elis-teal)"
              onClick={() => setActiveModal('expedidos')}
            />
            <ProdCard
              icon="⚡"
              label={t('dash.plantEff')}
              value={efLabel}
              sub={
                !hasEf
                  ? t('prod.waitingInput')
                  : efNum >= 94
                  ? `🟢 ${t('prod.goalMet')} ≥ 94%`
                  : `🔴 ${t('prod.belowGoal')}`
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
                {t('prod.globalYield')} ({selectedPlant.name})
              </h3>
              <span
                className="text-xs font-mono px-2.5 py-1 rounded font-bold shrink-0"
                style={{ background: 'var(--color-surface-3)', color: efColor }}
              >
                {efLabel} / {t('prod.goal')}
              </span>
            </div>

            <div className="progress-track relative" style={{ height: '32px' }}>
              {hasEf && (
                <div
                  className={`progress-fill ${efNum >= 94 ? 'meta-ok' : ''}`}
                  style={{
                    width: `${Math.min(100, Math.max(0, (efNum / efficiencyScale) * 100))}%`,
                    background: efNum >= 94 ? undefined : efColor,
                    fontSize: '0.85rem',
                    height: '100%',
                    borderRadius: '16px',
                  }}
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={efficiencyScale}
                  aria-valuenow={efNum}
                >
                  {efNum >= 22 ? efLabel : ''}
                </div>
              )}

              <div
                className="absolute top-0 bottom-0 flex flex-col justify-center transition-all"
                style={{ left: `${(94 / efficiencyScale) * 100}%`, zIndex: 10 }}
                title={t('prod.goal')}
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
              <span>{efficiencyScale}%</span>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3 sm:gap-5 text-xs" style={{ color: 'var(--color-text-muted)' }}>
              <span>
                📦 {t('prod.plantBalance')}{' '}
                <strong style={{ color: 'var(--color-status-warning)' }}>
                  {resumo.pendente.toLocaleString(locale)} kg
                </strong>
              </span>
              {resumo.debito_d1_kg > 0 && (
                <span>
                  📉 {t('prod.d1Balance')}{' '}
                  <strong className="text-red-400">
                    {resumo.debito_d1_kg.toLocaleString(locale)} kg (~{resumo.debito_d1_pcs.toLocaleString(locale)} pçs est.)
                  </strong>
                </span>
              )}
            </div>
          </div>

          {/* Per-client Efficiency */}
          <div className="card-glass overflow-hidden">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-3.5 sm:p-4 border-b border-white/5 gap-3">
              <h3 className="text-sm font-semibold m-0" style={{ color: 'var(--color-text-secondary)' }}>
                📊 {t('prod.realByClient')} ({filteredClientes.length})
              </h3>
              <FilterBar filters={filterConfigs} />
            </div>

            {/* MOBILE CARD VIEW (< 768px) */}
            <div className="md:hidden divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {filteredClientes.length === 0 ? (
                <div className="text-center py-8 text-xs px-4" style={{ color: 'var(--color-text-muted)' }}>
                  {t('prod.noClientReal')}
                </div>
              ) : (
                filteredClientes.map((c, i) => {
                  const ef = c.eficiencia ?? 0
                  const hasClientEf = c.eficiencia_disponivel && c.eficiencia !== null
                  const clientScale = Math.max(100, Math.ceil(ef / 10) * 10)
                  const efClr =
                    !hasClientEf
                      ? 'var(--color-text-muted)'
                      : ef >= 94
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
                          {hasClientEf ? `${ef.toFixed(1)}%` : t('prod.noEntry')}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl text-xs" style={{ background: 'var(--color-surface-2)' }}>
                        <div>
                          <span className="text-[10px] uppercase block" style={{ color: 'var(--color-text-muted)' }}>{t('prod.realInput')}</span>
                          <strong className="font-mono">{c.entrada_real.toLocaleString(locale)} kg</strong>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase block" style={{ color: 'var(--color-text-muted)' }}>{t('prod.realOutput')}</span>
                          <strong className="font-mono">{c.saida_real.toLocaleString(locale)} kg</strong>
                        </div>
                      </div>
                      <p className="text-[10px] m-0" style={{ color: 'var(--color-text-muted)' }}>
                        {t('prod.scheduledForShipping')} {c.peso_previsto.toLocaleString(locale)} kg
                      </p>

                      <div className="progress-track" style={{ height: '10px' }}>
                        {hasClientEf && (
                          <div
                            className={`progress-fill ${ef >= 94 ? 'meta-ok' : ''}`}
                            style={{ width: `${Math.min(100, (ef / clientScale) * 100)}%`, height: '100%', borderRadius: '6px' }}
                            role="progressbar"
                            aria-valuemin={0}
                            aria-valuemax={clientScale}
                            aria-valuenow={ef}
                            aria-label={`${t('prod.efficiency')} ${c.cliente}: ${ef.toFixed(1)}%`}
                          />
                        )}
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
                    <th>{t('common.status')}</th>
                    <th>{t('common.client')}</th>
                    <th>{t('prod.realInput')} (kg)</th>
                    <th>{t('prod.realOutput')} (kg)</th>
                    <th>{t('prod.efficiency')}</th>
                    <th>{t('prod.progress')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredClientes.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-8" style={{ color: 'var(--color-text-muted)' }}>
                        {t('prod.noClientReal')}
                      </td>
                    </tr>
                  ) : (
                    filteredClientes.map((c, i) => {
                      const ef = c.eficiencia ?? 0
                      const hasClientEf = c.eficiencia_disponivel && c.eficiencia !== null
                      const clientScale = Math.max(100, Math.ceil(ef / 10) * 10)
                      const efClr =
                        !hasClientEf
                          ? 'var(--color-text-muted)'
                          : ef >= 94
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
                          <td className="font-mono">{c.entrada_real.toLocaleString(locale)}</td>
                          <td className="font-mono">{c.saida_real.toLocaleString(locale)}</td>
                          <td>
                            <span className="font-mono font-bold" style={{ color: efClr }}>
                              {hasClientEf ? `${ef.toFixed(1)}%` : t('prod.noEntry')}
                            </span>
                          </td>
                          <td style={{ minWidth: '120px' }}>
                            <div className="progress-track" style={{ height: '14px' }}>
                              {hasClientEf && (
                                <div
                                  className={`progress-fill ${ef >= 94 ? 'meta-ok' : ''}`}
                                  style={{ width: `${Math.min(100, (ef / clientScale) * 100)}%`, height: '100%', borderRadius: '8px' }}
                                  role="progressbar"
                                  aria-valuemin={0}
                                  aria-valuemax={clientScale}
                                  aria-valuenow={ef}
                                  aria-label={`${t('prod.efficiency')} ${c.cliente}: ${ef.toFixed(1)}%`}
                                />
                              )}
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
