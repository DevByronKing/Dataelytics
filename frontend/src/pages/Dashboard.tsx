import { useExpedicao, useProducao } from '../hooks/useData'
import { useState } from 'react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import { HelpIcon } from '../components/HelpIcon'
import DatePicker from '../components/DatePicker'
import KPIDetailModal from '../components/KPIDetailModal'
import type { ModalVariant } from '../components/KPIDetailModal'
import {
  OperationalDataQualityBanner,
  OperationalErrorAlert,
  OperationalSkeleton,
  OperationalSyncBanner,
} from '../components/OperationalLoader'
import { useOmnichannel } from '../components/NotificationPreviewModal'
import { useOperational } from '../contexts/OperationalContext'
import { useLanguage } from '../i18n/LanguageContext'

export default function Dashboard() {
  const { selectedDate, setSelectedDate, selectedPlant, selectedPlantFilter } = useOperational()
  const { locale, t } = useLanguage()
  const {
    expedicoes,
    stats,
    loading: loadingExp,
    refreshing: refreshingExp,
    error: errorExp,
    refetch: refetchExp,
    updatedAt: updatedAtExp,
  } = useExpedicao(selectedDate, selectedPlantFilter)
  const {
    resumo,
    porCliente,
    tendencia7d,
    custoOculto,
    qualidadeDados,
    loading: loadingProd,
    refreshing: refreshingProd,
    error: errorProd,
    refetch: refetchProd,
    updatedAt: updatedAtProd,
  } = useProducao(selectedDate, selectedPlantFilter)

  const [activeModal, setActiveModal] = useState<ModalVariant | null>(null)
  const { dispatchAlert, openComposer, sending } = useOmnichannel()

  const isLoading = loadingExp || loadingProd
  const isRefreshing = refreshingExp || refreshingProd
  const loadError = errorProd || errorExp
  const updateTimes = [updatedAtExp, updatedAtProd].filter(
    (timestamp): timestamp is number => timestamp !== null
  )
  const lastUpdatedAt = updateTimes.length ? Math.min(...updateTimes) : null
  const lastUpdatedTime = lastUpdatedAt
    ? new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(lastUpdatedAt)
    : null
  const freshnessText = loadError
    ? `${t('dash.updateFailed')}${lastUpdatedTime ? ` · ${t('dash.updatedAt')} ${lastUpdatedTime}` : ''}`
    : lastUpdatedTime
    ? `${t('dash.updatedAt')} ${lastUpdatedTime}`
    : t('dash.waitingUpdate')

  const hasEf = resumo.eficiencia_disponivel && resumo.eficiencia_pct !== null
  const efNum = hasEf ? (resumo.eficiencia_pct as number) : 0
  const efLabel = hasEf ? `${Number(resumo.eficiencia_pct).toFixed(1)}%` : t('dash.noData')
  const efColor = !hasEf
    ? 'var(--color-text-muted)'
    : efNum >= 94
    ? 'var(--color-verde-sustentavel)'
    : 'var(--color-status-danger)'

  const andamentoPct =
    stats.andamento_pct !== null && stats.andamento_pct !== undefined
      ? `${stats.andamento_pct.toFixed(1)}%`
      : stats.total > 0
      ? `${((stats.concluidos / stats.total) * 100).toFixed(1)}%`
      : t('dash.noData')

  const debitoD1Kg = resumo.debito_d1_kg
  const debitoD1Pcs = resumo.debito_d1_pcs
  const penaltiEficiencia = resumo.penalidade_d1_pct

  const chartData = tendencia7d.map(item => ({
    ...item,
    axisTick: item.shortDate || item.data?.slice(5, 10).split('-').reverse().join('/') || item.name,
  }))
  const daysWithData7d = chartData.filter(d => d.has_data).length
  const pendingExpeditions = Math.max(0, stats.total - stats.concluidos)
  const shipmentRecommendation = stats.atrasados > 0
    ? t('dash.recommendOverdue')
    : pendingExpeditions > 0
    ? t('dash.recommendPending')
    : t('dash.recommendComplete')
  const currencyFormat = new Intl.NumberFormat(locale, { style: 'currency', currency: 'BRL', maximumFractionDigits: 2 })
  const compactCurrencyFormat = new Intl.NumberFormat(locale, { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
  const numberFormat = new Intl.NumberFormat(locale)
  const tonnageFormat = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })

  return (
    <div className="space-y-4 sm:space-y-6 relative" style={{ animation: 'var(--animate-in)' }} id="dashboard-view">
      {/* Structured Mobile & Notebook Clean Header */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-bold m-0 leading-snug" style={{ color: 'var(--color-text-primary)' }}>
              {t('dash.header')}
            </h1>
            <p className="text-[11px] sm:text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
              {selectedPlant.name} ({selectedPlant.uf}) • {t('dash.headerSub')} • {t('dash.live')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                openComposer({
                  titulo: `Síntese Executiva — ${selectedPlant.name} (${selectedPlant.uf})`,
                  destinatarioGrupo: 'diretoria',
                  plantaNome: `${selectedPlant.name} (${selectedPlant.uf})`,
                  dataRef: selectedDate || 'Hoje',
                  tipo: stats.atrasados > 0 ? 'atrasado' : 'concluido',
                  mensagem:
                    `📊 *SÍNTESE EXECUTIVA — ${selectedPlant.name.toUpperCase()} (${selectedPlant.uf})*\n` +
                    `📅 *Período:* ${selectedDate || 'Hoje (BRT)'}\n\n` +
                    `⚡ *Eficiência Oficial da Planta:* *${efLabel}* (Meta: ≥ 94%)\n` +
                    `📥 *Recebido Sujo:* ${numberFormat.format(resumo.entrada_total)} kg | 📤 *Expedido Limpo:* ${numberFormat.format(resumo.saida_total)} kg\n` +
                    `🚚 *Farol da Expedição:* ${stats.concluidos}/${stats.total} concluídas (${andamentoPct}) | 🔴 ${stats.atrasados} atraso(s) | 🟡 ${stats.proximos} próximo(s)\n` +
                    `💰 *Custo Oculto Estimado (30d):* ${currencyFormat.format(custoOculto.total_mensal)}\n\n` +
                    `_Relatório gerado via Fonte Canônica — Dataelytics Elis_`,
                })
              }
              className="px-3 py-1.5 rounded-full text-xs font-bold text-white flex items-center gap-1.5 shadow-md transition-transform hover:scale-105 whitespace-nowrap"
              style={{ background: 'linear-gradient(135deg, #009B98, #059669)' }}
            >
              <span>📣</span> {t('notif.notifyMgmtBtn')}
            </button>
            <DatePicker value={selectedDate} onChange={setSelectedDate} />
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[10px] font-semibold whitespace-nowrap"
              style={{
                background: 'var(--color-surface-2)',
                border: '1px solid var(--border-subtle)',
                color: loadError ? 'var(--color-status-danger)' : 'var(--color-text-muted)',
              }}
              title={isRefreshing ? t('dash.updating') : freshnessText}
              aria-label={isRefreshing ? t('dash.updating') : freshnessText}
            >
              {isRefreshing ? (
                <span
                  className="h-2.5 w-2.5 rounded-full border-2 border-t-transparent animate-spin"
                  style={{ borderColor: 'var(--color-elis-teal)', borderTopColor: 'transparent' }}
                />
              ) : (
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ background: loadError ? 'var(--color-status-danger)' : 'var(--color-status-ok)' }}
                />
              )}
              <span>{freshnessText}</span>
            </span>
          </div>
        </div>
      </div>

      <OperationalSyncBanner loading={isLoading} moduleName="o Dashboard Executivo" />

      <OperationalErrorAlert
        error={loadError}
        contextLabel="os indicadores canônicos"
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

          {/* ESTIMATIVA DE PASSIVO D-1 */}
          {debitoD1Kg > 0 && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3.5 sm:p-4 flex items-start gap-3">
              <div className="text-xl sm:text-2xl mt-0.5 shrink-0">🚨</div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                  <div>
                    <h2 className="text-red-400 font-bold text-xs sm:text-sm inline-flex flex-wrap items-center m-0 leading-snug">
                      <span>{t('dash.d1Title')}</span>
                      <HelpIcon text={t('dash.d1Help')} />
                    </h2>
                    <p className="text-red-400/85 text-xs mt-1 leading-relaxed max-w-3xl">
                      {t('dash.previousDayBalance')}: <strong>{numberFormat.format(debitoD1Kg)} kg</strong>{' '}
                      (~{numberFormat.format(debitoD1Pcs)} {t('dash.estimatedPieces')}).
                      {hasEf && penaltiEficiencia > 0 && (
                        <>
                          {' '}{t('dash.adjustedEfficiency')}:{' '}
                          <strong>{resumo.eficiencia_ajustada_d1_estimada?.toFixed(1)}%</strong> (-{penaltiEficiencia.toFixed(1)} p.p.).
                        </>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => {
                      const text =
                        `🚨 *ALERTA OPERACIONAL: PASSIVO D-1 (${selectedPlant.name.toUpperCase()})* 🚨\n\n` +
                        `📉 *Saldo D-1:* ${debitoD1Kg.toLocaleString('pt-BR')} kg (~${debitoD1Pcs.toLocaleString('pt-BR')} peças est.)\n` +
                        `⚡ *Eficiência Oficial da Planta:* ${efLabel} (Meta: ≥ 94%)\n` +
                        `🔴 *Expedições em Atraso:* ${stats.atrasados}\n\n` +
                        `_Dataelytics Elis • Fonte Canônica_`

                      dispatchAlert({
                        titulo: `Alerta Passivo D-1 — ${selectedPlant.name}`,
                        mensagem: text,
                        cliente: 'Diretoria & Supervisão CNN',
                        tipo: 'atrasado',
                      })
                    }}
                    className="w-full sm:w-auto flex items-center justify-center gap-2 whitespace-nowrap px-4 py-2 rounded-lg text-xs font-bold transition-transform hover:scale-105 shadow-md disabled:opacity-50 shrink-0"
                    style={{ background: '#25D366', color: 'white' }}
                  >
                    <span>📲</span>
                    {sending ? t('common.loading') : t('dash.notifyMgmt')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* KPI Row — 2 cols mobile, 3 cols tablet/notebook, 5 cols wide desktop/TV */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2.5 sm:gap-4">
            <KPICard
              label={t('dash.kpiProgress')}
              value={andamentoPct}
              sub={`${numberFormat.format(stats.concluidos)} ${t('dash.completedOfTotal')} ${numberFormat.format(stats.total)} ${t('dash.routes')}`}
              icon="🚀"
              variant={stats.total > 0 && stats.concluidos === stats.total ? 'success' : 'info'}
              onClick={() => setActiveModal('andamento')}
            />
            <KPICard
              label={t('dash.kpiPlanned')}
              value={stats.total}
              sub={`${tonnageFormat.format(stats.peso_previsto_total / 1000)} t ${t('dash.scheduled')}`}
              icon="📋"
              onClick={() => setActiveModal('total')}
            />
            <KPICard
              label={t('dash.kpiShipped')}
              value={stats.concluidos}
              sub={`${tonnageFormat.format(resumo.saida_total / 1000)} t ${t('dash.outgoing')}`}
              icon="✅"
              variant="success"
              onClick={() => setActiveModal('expedidos')}
            />
            <KPICard
              label={t('dash.kpiDelayed')}
              value={stats.atrasados}
              sub={stats.atrasados > 0 ? t('dash.priorityAction') : t('dash.noDeviations')}
              icon="🔴"
              variant="danger"
              onClick={() => setActiveModal('atrasados')}
            />
            <KPICard
              label={t('dash.kpiRealEff')}
              value={efLabel}
              sub={hasEf ? t('dash.goal94') : t('dash.noEntryToday')}
              icon="⚡"
              variant={hasEf ? (efNum >= 94 ? 'success' : 'danger') : undefined}
              className="col-span-2 sm:col-span-2 xl:col-span-1"
              onClick={() => setActiveModal('eficiencia')}
            />
          </div>

          {/* Tendência dos Últimos 7 Dias + Estimativa Financeira */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 card-glass p-4 sm:p-6">
              <div className="flex flex-wrap justify-between items-start sm:items-center gap-2 mb-4">
                <div>
                  <h3 className="text-sm font-semibold flex items-center gap-2 m-0" style={{ color: 'var(--color-text-primary)' }}>
                    📈 {t('dash.trendTitle')} ({chartData.length} {t('dash.days')})
                  </h3>
                  <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                    {daysWithData7d} / 7 {t('dash.daysWithInput')} • {t('dash.gapsHonest')}
                  </p>
                </div>
                <span
                  className="text-[10px] font-mono px-2.5 py-1 rounded-full font-bold shrink-0"
                  style={{ background: 'rgba(250, 204, 21, 0.14)', color: '#FACC15' }}
                >
                  {t('dash.goal94')}
                </span>
              </div>

              {daysWithData7d === 0 ? (
                <div
                  className="h-52 rounded-xl flex flex-col items-center justify-center text-center p-4 gap-2"
                  style={{ background: 'var(--color-surface-2)', border: '1px dashed var(--border-subtle)' }}
                >
                  <span className="text-2xl">📭</span>
                  <p className="text-xs font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                    {t('dash.noProduction7d')} {selectedDate || t('common.today')}
                  </p>
                  <div className="flex flex-wrap justify-center gap-1.5 mt-1">
                    {chartData.map(d => (
                      <span
                        key={d.data}
                        className="text-[10px] font-mono px-2 py-0.5 rounded"
                        style={{ background: 'var(--color-surface-3)', color: 'var(--color-text-muted)' }}
                      >
                        {d.axisTick}: —
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -18, bottom: 2 }}>
                      <defs>
                        <linearGradient id="colorEf" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#009B98" stopOpacity={0.65} />
                          <stop offset="95%" stopColor="#009B98" stopOpacity={0.04} />
                        </linearGradient>
                      </defs>
                      <XAxis
                        dataKey="axisTick"
                        stroke="var(--color-text-muted)"
                        fontSize={10}
                        tickLine={false}
                        axisLine={false}
                        interval={0}
                      />
                      <YAxis
                        stroke="var(--color-text-muted)"
                        fontSize={10}
                        tickLine={false}
                        axisLine={false}
                        domain={[0, 100]}
                        unit="%"
                      />
                      <Tooltip
                        labelFormatter={(_label, payload) => payload?.[0]?.payload?.label || _label}
                        formatter={(val: any, _name, item: any) => {
                          const p = item?.payload
                          if (!p?.has_data || val === null || val === undefined) {
                            return [t('dash.noDataToday'), t('prod.efficiency')]
                          }
                          return [
                            `${Number(val).toFixed(1)}% (${numberFormat.format(Math.round(p?.saida || 0))} / ${numberFormat.format(Math.round(p?.entrada || 0))} kg)`,
                            t('prod.efficiency'),
                          ]
                        }}
                        contentStyle={{
                          background: 'var(--color-surface-1)',
                          border: '1px solid var(--glass-border)',
                          borderRadius: '10px',
                          color: 'var(--color-text-primary)',
                          fontSize: '12px',
                        }}
                      />
                      <ReferenceLine y={94} stroke="#FACC15" strokeDasharray="4 4" strokeWidth={1.5} />
                      <Area
                        type="monotone"
                        dataKey="eficiencia"
                        connectNulls={false}
                        stroke="#00C9C5"
                        fillOpacity={1}
                        fill="url(#colorEf)"
                        strokeWidth={2.5}
                        dot={{ r: 3.5, fill: '#00C9C5', strokeWidth: 1.5, stroke: '#0B1120' }}
                        activeDot={{ r: 5.5, fill: '#FACC15' }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Estimativa Paramétrica Financeira */}
            <div className="card-glass p-4 sm:p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <h3 className="text-sm font-semibold inline-flex items-center m-0" style={{ color: 'var(--color-text-primary)' }}>
                    💰 {t('dash.hiddenCost')}
                    <HelpIcon text="Estimativa paramétrica baseada em atrasos e rotas avulsas reais registrados nos últimos 30 dias. Valores não representam faturamento contábil auditado." />
                  </h3>
                  <span
                    className="text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0"
                    style={{ background: 'rgba(245,158,11,0.16)', color: 'var(--color-status-warning)' }}
                  >
                    {t('dash.estimate30d')}
                  </span>
                </div>
                <p className="text-[11px] mb-3" style={{ color: 'var(--color-text-muted)' }}>
                  {numberFormat.format(custoOculto.atrasos_30d)} atraso(s) • {numberFormat.format(custoOculto.rotas_avulsas_30d)} rota(s) avulsa(s) • 30d
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5 mb-3">
                <div className="bg-red-500/10 border border-red-500/25 rounded-xl p-3 text-center">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-red-400">
                    {t('dash.estimatedTotal')} (30d)
                  </span>
                  <div className="text-xl sm:text-2xl font-mono font-extrabold text-red-400 mt-0.5">
                    {currencyFormat.format(custoOculto.total_mensal)}
                  </div>
                </div>

                <div
                  className="rounded-xl p-3 text-center"
                  style={{
                    background: 'rgba(16, 185, 129, 0.10)',
                    border: '1px solid rgba(16, 185, 129, 0.28)',
                  }}
                >
                  <span className="text-[10px] uppercase tracking-wider font-bold" style={{ color: 'var(--color-status-ok)' }}>
                    {t('dash.annualSavings')}
                  </span>
                  <div className="text-lg sm:text-xl font-mono font-extrabold mt-0.5" style={{ color: 'var(--color-status-ok)' }}>
                    {compactCurrencyFormat.format(custoOculto.economia_anual_planta)}
                  </div>
                  <span className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
                    (~{compactCurrencyFormat.format(custoOculto.economia_mensal_planta)} {t('dash.monthlyEstimate')})
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between" style={{ color: 'var(--color-text-muted)' }}>
                  <span>{t('dash.extraFuelEstimate')}</span>
                  <span className="font-mono">
                    {compactCurrencyFormat.format(custoOculto.combustivel_extra)}
                  </span>
                </div>
                <div className="flex justify-between" style={{ color: 'var(--color-text-muted)' }}>
                  <span>{t('dash.overtimeEstimate')}</span>
                  <span className="font-mono">
                    {compactCurrencyFormat.format(custoOculto.horas_extras)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Middle row: Efficiency bar + Expedition summary */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 card-glass p-4 sm:p-6">
              <h3 className="text-sm font-semibold mb-4 flex items-center gap-2" style={{ color: 'var(--color-text-primary)' }}>
                ⚡ {t('dash.officialEfficiency')}
                <HelpIcon text={t('dash.efficiencyHelp')} />
              </h3>
              <div className="flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-6 mb-4">
                <div>
                  <p className="font-mono text-3xl sm:text-4xl font-bold" style={{ color: efColor }}>
                    {efLabel}
                  </p>
                  <p className="text-xs mt-1" style={{ color: 'var(--color-text-muted)' }}>
                    {t('dash.goal94')}
                  </p>
                </div>
                <div className="flex-1 space-y-3 min-w-0">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1 font-medium">
                      <span style={{ color: 'var(--color-text-primary)' }}>
                        {t('dash.officialFormula')}
                      </span>
                      <span className="font-mono font-bold" style={{ color: efColor }}>
                        {efLabel}
                      </span>
                    </div>
                    <div className="progress-track relative" style={{ background: 'var(--color-surface-3)', height: '24px' }}>
                      {hasEf && (
                        <div
                          className={`progress-fill ${efNum >= 94 ? 'meta-ok' : ''}`}
                          style={{
                            width: `${Math.min(100, Math.max(4, efNum))}%`,
                            background: efColor,
                            height: '100%',
                          }}
                        >
                          {efNum >= 22 ? efLabel : ''}
                        </div>
                      )}
                      <div
                        className="absolute top-0 bottom-0 flex flex-col justify-center"
                        style={{ left: '94%', zIndex: 10 }}
                        title={t('dash.goal94')}
                      >
                        <div className="h-[130%] w-[3px] absolute -top-[15%] bg-yellow-400 shadow-[0_0_10px_rgba(250,204,21,0.8)] rounded-full" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:gap-3 mt-4">
                <MiniStat label={t('dash.inflow')} value={`${tonnageFormat.format(resumo.entrada_total / 1000)} t`} color="var(--color-status-info)" />
                <MiniStat label={t('dash.outflow')} value={`${tonnageFormat.format(resumo.saida_total / 1000)} t`} color="var(--color-elis-teal)" />
                <MiniStat label={t('dash.plantBalance')} value={`${tonnageFormat.format(resumo.pendente / 1000)} t`} color="var(--color-status-warning)" />
              </div>
            </div>

            <div className="card-glass p-4 sm:p-6">
              <h3 className="text-sm font-semibold mb-4" style={{ color: 'var(--color-text-primary)' }}>
                🚚 {t('dash.expeditionBeacon')}
              </h3>
              <div className="space-y-3">
                <StatRow label={t('dash.onTime')} value={stats.no_prazo} dot="ok" />
                <StatRow label={t('dash.nearLimit')} value={stats.proximos} dot="warning" />
                <StatRow label={t('dash.kpiDelayed')} value={stats.atrasados} dot="danger" />
                <StatRow label={t('dash.completed')} value={stats.concluidos} dot="done" />
                <hr className="border-white/5 my-2" />
                <StatRow label={t('dash.totalLoads')} value={stats.total} bold />
              </div>
            </div>
          </div>

          {/* Síntese executiva a partir dos indicadores já carregados */}
          <div className="ai-panel p-4 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3.5">
              <h3 className="text-sm font-semibold flex items-center gap-2 m-0" style={{ color: 'var(--color-elis-teal)' }}>
                📊 {t('dash.executiveSynthesis')}
              </h3>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('open-ai'))}
                className="text-xs font-bold hover:underline text-left sm:text-right"
                style={{ color: 'var(--color-elis-teal)' }}
              >
                {t('dash.openCopilot')}
              </button>
            </div>
            <p className="text-[11px] mb-3" style={{ color: 'var(--color-text-muted)' }}>
              {t('dash.executiveSynthesisSub')}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <section className="rounded-xl p-3.5" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold" style={{ color: 'var(--color-text-secondary)' }}>{t('dash.officialEfficiency')}</span>
                  <span
                    className="text-[10px] px-2 py-0.5 rounded-full font-bold"
                    style={{
                      color: !hasEf ? 'var(--color-text-muted)' : efNum >= 94 ? 'var(--color-status-ok)' : 'var(--color-status-danger)',
                      background: !hasEf ? 'var(--color-surface-3)' : efNum >= 94 ? 'rgba(16,185,129,.12)' : 'rgba(239,68,68,.12)',
                    }}
                  >
                    {hasEf ? (efNum >= 94 ? t('prod.goalMet') : t('prod.belowGoal')) : t('dash.noData')}
                  </span>
                </div>
                <strong className="block text-2xl font-mono mt-2" style={{ color: efColor }}>{efLabel}</strong>
                <span className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                  {t('dash.inputOutput')}: {numberFormat.format(resumo.entrada_total)} / {numberFormat.format(resumo.saida_total)} kg
                </span>
              </section>

              <section className="rounded-xl p-3.5" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}>
                <span className="text-xs font-semibold" style={{ color: 'var(--color-text-secondary)' }}>{t('dash.shipmentStatus')}</span>
                <strong className="block text-2xl font-mono mt-2" style={{ color: stats.atrasados > 0 ? 'var(--color-status-danger)' : 'var(--color-text-primary)' }}>
                  {numberFormat.format(stats.concluidos)} / {numberFormat.format(stats.total)}
                </strong>
                <span className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                  {numberFormat.format(stats.atrasados)} {t('dash.overdueSummary')} · {numberFormat.format(pendingExpeditions)} {t('dash.pendingSummary')}
                </span>
              </section>

              <section className="rounded-xl p-3.5" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}>
                <span className="text-xs font-semibold" style={{ color: 'var(--color-text-secondary)' }}>{t('dash.priorityAction')}</span>
                <p className="text-sm font-semibold leading-relaxed mt-2 mb-0" style={{ color: stats.atrasados > 0 ? 'var(--color-status-danger)' : 'var(--color-text-primary)' }}>
                  {stats.total > 0 ? shipmentRecommendation : t('dash.noData')}
                </p>
                {debitoD1Kg > 0 && (
                  <span className="block text-[11px] mt-1.5" style={{ color: 'var(--color-status-warning)' }}>
                    {t('dash.d1Summary')} {numberFormat.format(debitoD1Kg)} kg
                  </span>
                )}
              </section>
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
    </div>
  )
}

function KPICard({
  label,
  value,
  sub,
  icon,
  variant,
  className = '',
  onClick,
}: {
  label: string
  value: string | number
  sub?: string
  icon: string
  variant?: string
  className?: string
  onClick?: () => void
}) {
  return (
    <div
      className={`kpi-card ${variant || ''} ${className}`}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={e => e.key === 'Enter' && onClick?.()}
    >
      <div className="flex items-center justify-between mb-1">
        <span className="text-[11px] sm:text-xs font-medium truncate" style={{ color: 'var(--color-text-muted)' }}>
          {label}
        </span>
        <span className="text-sm sm:text-lg shrink-0">{icon}</span>
      </div>
      <p className="font-mono text-xl sm:text-2xl font-bold" style={{ color: 'var(--color-text-primary)' }}>
        {value}
      </p>
      <span className="text-[10px] mt-1 block truncate" style={{ color: 'var(--color-text-muted)', opacity: 0.8 }}>
        {sub}
      </span>
    </div>
  )
}

function MiniStat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="text-center p-2.5 rounded-lg" style={{ background: 'var(--color-surface-3)' }}>
      <p className="font-mono text-sm sm:text-lg font-bold" style={{ color }}>
        {value}
      </p>
      <p className="text-[10px] mt-0.5 leading-tight" style={{ color: 'var(--color-text-muted)' }}>
        {label}
      </p>
    </div>
  )
}

function StatRow({ label, value, dot, bold }: { label: string; value: number; dot?: string; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        {dot && <span className={`status-dot ${dot}`} />}
        <span
          className={`text-xs sm:text-sm ${bold ? 'font-semibold' : ''}`}
          style={{ color: bold ? 'var(--color-text-primary)' : 'var(--color-text-secondary)' }}
        >
          {label}
        </span>
      </div>
      <span
        className={`font-mono text-xs sm:text-sm ${bold ? 'font-bold' : 'font-medium'}`}
        style={{ color: 'var(--color-text-primary)' }}
      >
        {value}
      </span>
    </div>
  )
}
