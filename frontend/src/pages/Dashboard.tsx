import { useExpedicao, useProducao } from '../hooks/useData'
import { apiFetch } from '../lib/supabase'
import { buildOperationalQuery, createRequestGuard, formatCanonicalEfficiency } from '../lib/requestGuard'
import { exportToPDF } from '../lib/exportUtils'
import { useState, useEffect, useCallback, useRef } from 'react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import { HelpIcon } from '../components/HelpIcon'
import DatePicker from '../components/DatePicker'
import KPIDetailModal from '../components/KPIDetailModal'
import type { ModalVariant } from '../components/KPIDetailModal'
import IngestionModal from '../components/IngestionModal'
import {
  OperationalDataQualityBanner,
  OperationalErrorAlert,
  OperationalSkeleton,
  OperationalSyncBanner,
} from '../components/OperationalLoader'
import { useOmnichannel } from '../components/NotificationPreviewModal'
import { useToast } from '../contexts/ToastContext'
import { useOperational } from '../contexts/OperationalContext'

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}

export default function Dashboard() {
  const { selectedDate, setSelectedDate, selectedPlant, selectedPlantFilter } = useOperational()
  const [escopoROI, setEscopoROI] = useState<'planta' | 'regional'>('planta')
  const [showIngestion, setShowIngestion] = useState(false)
  const {
    expedicoes,
    stats,
    loading: loadingExp,
    refreshing: refreshingExp,
    error: errorExp,
    refetch: refetchExp,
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
  } = useProducao(selectedDate, selectedPlantFilter)

  const [insights, setInsights] = useState<string>('')
  const [insightsError, setInsightsError] = useState<string | null>(null)
  const [loadingInsights, setLoadingInsights] = useState<boolean>(true)
  const insightsGuardRef = useRef(createRequestGuard())

  const [activeModal, setActiveModal] = useState<ModalVariant | null>(null)
  const { dispatchAlert, sending } = useOmnichannel()
  const toast = useToast()

  const isLoading = loadingExp || loadingProd
  const isRefreshing = refreshingExp || refreshingProd
  const loadError = errorProd || errorExp

  const loadInsights = useCallback(() => {
    const token = insightsGuardRef.current.next()
    setLoadingInsights(true)
    setInsightsError(null)
    const qs = buildOperationalQuery({ targetDate: selectedDate, planta: selectedPlantFilter, dateKey: 'date' })
    apiFetch<{ data: { insights: string } }>(`/ai/insights${qs}`, { signal: token.signal })
      .then(r => {
        if (!token.isLatest()) return
        setInsights(r.data.insights)
      })
      .catch(e => {
        if (isAbortError(e) || !token.isLatest()) return
        setInsights('')
        setInsightsError(e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        if (token.isLatest()) setLoadingInsights(false)
      })
  }, [selectedDate, selectedPlantFilter])

  useEffect(() => {
    const guard = insightsGuardRef.current
    setInsights('')
    loadInsights()
    window.addEventListener('data-refresh', loadInsights)
    return () => {
      guard.abort()
      window.removeEventListener('data-refresh', loadInsights)
    }
  }, [loadInsights])

  const hasEf = resumo.eficiencia_disponivel && resumo.eficiencia_pct !== null
  const efNum = hasEf ? (resumo.eficiencia_pct as number) : 0
  const efLabel = formatCanonicalEfficiency(resumo.eficiencia_pct, resumo.eficiencia_disponivel)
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
      : 'Sem dados'

  const debitoD1Kg = resumo.debito_d1_kg
  const debitoD1Pcs = resumo.debito_d1_pcs
  const penaltiEficiencia = resumo.penalidade_d1_pct

  const multEscopo = escopoROI === 'regional' ? 15 : 1
  const custoEscopoMensal = custoOculto.total_mensal * multEscopo
  const economiaEscopoMensal = custoOculto.economia_mensal_planta * multEscopo
  const economiaEscopoAnual =
    escopoROI === 'regional'
      ? custoOculto.economia_anual_regional_15_plantas || custoOculto.economia_mensal_planta * 12 * 15
      : custoOculto.economia_anual_planta

  const chartData = tendencia7d.map(item => ({
    ...item,
    axisTick: item.shortDate || item.data?.slice(5, 10).split('-').reverse().join('/') || item.name,
  }))
  const daysWithData7d = chartData.filter(d => d.has_data).length

  return (
    <div className="space-y-4 sm:space-y-6 relative" style={{ animation: 'var(--animate-in)' }} id="dashboard-view">
      {/* Structured Mobile-Clean Header */}
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-bold m-0 leading-snug" style={{ color: 'var(--color-text-primary)' }}>
              Visão Executiva & Impacto
            </h1>
            <p className="text-[11px] sm:text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
              {selectedPlant.name} ({selectedPlant.uf}) • Indicadores canônicos (sem dados mock)
            </p>
          </div>
          <div className="shrink-0">
            <DatePicker value={selectedDate} onChange={setSelectedDate} placeholder="Hoje" />
          </div>
        </div>

        {/* Action Strip */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex-1 sm:flex-initial grid grid-cols-2 sm:flex rounded-lg p-1 text-xs font-bold"
            style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => setEscopoROI('planta')}
              className="px-2.5 py-1.5 rounded-md transition-all text-center truncate"
              style={{
                background: escopoROI === 'planta' ? 'var(--color-elis-teal)' : 'transparent',
                color: escopoROI === 'planta' ? '#fff' : 'var(--color-text-secondary)',
              }}
            >
              🏭 {selectedPlant.name}
            </button>
            <button
              type="button"
              onClick={() => setEscopoROI('regional')}
              className="px-2.5 py-1.5 rounded-md transition-all text-center truncate"
              style={{
                background: escopoROI === 'regional' ? 'var(--color-elis-teal)' : 'transparent',
                color: escopoROI === 'regional' ? '#fff' : 'var(--color-text-secondary)',
              }}
              title="Projeção estimada escalada para 15 unidades da Regional CNN"
            >
              🌎 Regional (15x est.)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowIngestion(true)}
            className="px-3 py-2 rounded-lg text-xs font-bold transition-transform hover:scale-105 flex items-center justify-center gap-1.5 whitespace-nowrap"
            style={{
              background: 'var(--color-surface-2)',
              color: 'var(--color-elis-teal)',
              border: '1px solid rgba(0, 155, 152, 0.3)',
            }}
          >
            🔄 Ingestão / Excel
          </button>

          <button
            type="button"
            onClick={() => {
              exportToPDF('dashboard-view', `relatorio_executivo_elis_${selectedDate || 'hoje'}.pdf`)
              toast.info('Gerando PDF Executivo', 'O download iniciará em instantes.')
            }}
            className="hidden sm:flex px-3 py-2 rounded-lg text-xs font-semibold transition-transform hover:scale-105 items-center gap-1.5 whitespace-nowrap"
            style={{
              background: 'var(--color-surface-2)',
              color: 'var(--color-text-secondary)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            📄 Exportar PDF
          </button>
        </div>
      </div>

      <OperationalSyncBanner loading={isLoading} refreshing={isRefreshing} moduleName="o Dashboard Executivo" />

      <OperationalErrorAlert
        error={loadError}
        contextLabel="os indicadores canônicos"
        onRetry={() => {
          refetchExp()
          refetchProd()
          loadInsights()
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
                      <span>Passivo D-1 (Estimativa de Carga Herdada)</span>
                      <HelpIcon text="Saldo não expedido de ontem (D-1) em producao_diaria real. A contagem em peças usa estimativa de 0,45 kg/peça e não altera a Eficiência Oficial da Planta (Saída ÷ Entrada)." />
                    </h2>
                    <p className="text-red-400/85 text-xs mt-1 leading-relaxed max-w-3xl">
                      Saldo real de D-1: <strong>{debitoD1Kg.toLocaleString('pt-BR')} kg</strong>{' '}
                      (~{debitoD1Pcs.toLocaleString('pt-BR')} peças estimadas a 0,45 kg/peça).
                      {hasEf && penaltiEficiencia > 0 && (
                        <>
                          {' '}Eficiência ajustada estimada:{' '}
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
                    {sending ? 'Registrando...' : 'Notificar Gestão'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-4">
            <KPICard
              label="Andamento Doca"
              value={andamentoPct}
              sub={`${stats.concluidos} de ${stats.total} rotas`}
              icon="🚀"
              variant={stats.total > 0 && stats.concluidos === stats.total ? 'success' : 'info'}
              onClick={() => setActiveModal('andamento')}
            />
            <KPICard
              label="Cargas Previstas"
              value={stats.total}
              sub={`${(stats.peso_previsto_total / 1000).toFixed(1)}t programadas`}
              icon="📋"
              onClick={() => setActiveModal('total')}
            />
            <KPICard
              label="Expedidas"
              value={stats.concluidos}
              sub={`${(resumo.saida_total / 1000).toFixed(1)}t em saídas reais`}
              icon="✅"
              variant="success"
              onClick={() => setActiveModal('expedidos')}
            />
            <KPICard
              label="Em Atraso"
              value={stats.atrasados}
              sub={stats.atrasados > 0 ? 'Ação prioritária' : 'Zero desvios'}
              icon="🔴"
              variant="danger"
              onClick={() => setActiveModal('atrasados')}
            />
            <KPICard
              label="Eficiência da Planta"
              value={efLabel}
              sub={hasEf ? 'Meta corporativa ≥ 94%' : 'Sem entrada real no dia'}
              icon="⚡"
              variant={hasEf ? (efNum >= 94 ? 'success' : 'danger') : undefined}
              className="col-span-2 lg:col-span-1"
              onClick={() => setActiveModal('eficiencia')}
            />
          </div>

          {/* Tendência dos Últimos 7 Dias + Estimativa Financeira */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 card-glass p-4 sm:p-6">
              <div className="flex flex-wrap justify-between items-start sm:items-center gap-2 mb-4">
                <div>
                  <h3 className="text-sm font-semibold flex items-center gap-2 m-0" style={{ color: 'var(--color-text-primary)' }}>
                    📈 Tendência dos Últimos 7 Dias ({chartData.length} dias corridos)
                  </h3>
                  <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                    {daysWithData7d} de 7 dia(s) com apontamento real de entrada • dias sem dados exibem lacuna honesta
                  </p>
                </div>
                <span
                  className="text-[10px] font-mono px-2.5 py-1 rounded-full font-bold shrink-0"
                  style={{ background: 'rgba(250, 204, 21, 0.14)', color: '#FACC15' }}
                >
                  Meta: 94%
                </span>
              </div>

              {daysWithData7d === 0 ? (
                <div
                  className="h-52 rounded-xl flex flex-col items-center justify-center text-center p-4 gap-2"
                  style={{ background: 'var(--color-surface-2)', border: '1px dashed var(--border-subtle)' }}
                >
                  <span className="text-2xl">📭</span>
                  <p className="text-xs font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                    Sem apontamentos reais de produção nos 7 dias até {selectedDate || 'hoje'}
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
                            return ['Sem apontamentos no dia', 'Eficiência']
                          }
                          return [
                            `${Number(val).toFixed(1)}% (${Math.round(p?.saida || 0).toLocaleString('pt-BR')} / ${Math.round(p?.entrada || 0).toLocaleString('pt-BR')} kg)`,
                            'Eficiência',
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
                    💰 Custo Oculto (Estimativa)
                    <HelpIcon text="Estimativa paramétrica baseada em atrasos e rotas avulsas reais registrados nos últimos 30 dias. Valores não representam faturamento contábil auditado." />
                  </h3>
                  <span
                    className="text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0"
                    style={{ background: 'rgba(245,158,11,0.16)', color: 'var(--color-status-warning)' }}
                  >
                    {escopoROI === 'regional' ? 'Est. 15x' : 'Est. 30d'}
                  </span>
                </div>
                <p className="text-[11px] mb-3" style={{ color: 'var(--color-text-muted)' }}>
                  {custoOculto.atrasos_30d * multEscopo} atraso(s) • {custoOculto.rotas_avulsas_30d * multEscopo} rota(s) avulsa(s) em 30d
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5 mb-3">
                <div className="bg-red-500/10 border border-red-500/25 rounded-xl p-3 text-center">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-red-400">
                    Custo Estimado (30d)
                  </span>
                  <div className="text-xl sm:text-2xl font-mono font-extrabold text-red-400 mt-0.5">
                    R$ {custoEscopoMensal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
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
                    Economia Anual Estimada
                  </span>
                  <div className="text-lg sm:text-xl font-mono font-extrabold mt-0.5" style={{ color: 'var(--color-status-ok)' }}>
                    R$ {economiaEscopoAnual.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}/ano
                  </div>
                  <span className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
                    (~R$ {economiaEscopoMensal.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}/mês estimados)
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between" style={{ color: 'var(--color-text-muted)' }}>
                  <span>Combustível Extra (est.)</span>
                  <span className="font-mono">
                    R$ {(custoOculto.combustivel_extra * multEscopo).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}
                  </span>
                </div>
                <div className="flex justify-between" style={{ color: 'var(--color-text-muted)' }}>
                  <span>Horas Extras (est.)</span>
                  <span className="font-mono">
                    R$ {(custoOculto.horas_extras * multEscopo).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Middle row: Efficiency bar + Expedition summary */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 card-glass p-4 sm:p-6">
              <h3 className="text-sm font-semibold mb-4 flex items-center gap-2" style={{ color: 'var(--color-text-primary)' }}>
                ⚡ Eficiência da Planta (Fonte Canônica)
                <HelpIcon text="Fórmula oficial única: (Saída real ÷ Entrada real) × 100 em producao_diaria (excluindo origem='mock'). Idêntica no Dashboard, Produção, TV e Copiloto IA." />
              </h3>
              <div className="flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-6 mb-4">
                <div>
                  <p className="font-mono text-3xl sm:text-4xl font-bold" style={{ color: efColor }}>
                    {efLabel}
                  </p>
                  <p className="text-xs mt-1" style={{ color: 'var(--color-text-muted)' }}>
                    Meta Corporativa: ≥ 94%
                  </p>
                </div>
                <div className="flex-1 space-y-3 min-w-0">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1 font-medium">
                      <span style={{ color: 'var(--color-text-primary)' }}>
                        Rendimento (Saída ÷ Entrada)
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
                        title="Meta: 94%"
                      >
                        <div className="h-[130%] w-[3px] absolute -top-[15%] bg-yellow-400 shadow-[0_0_10px_rgba(250,204,21,0.8)] rounded-full" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:gap-3 mt-4">
                <MiniStat label="Entrada Real" value={`${(resumo.entrada_total / 1000).toFixed(1)}t`} color="var(--color-status-info)" />
                <MiniStat label="Saída Real" value={`${(resumo.saida_total / 1000).toFixed(1)}t`} color="var(--color-elis-teal)" />
                <MiniStat label="Saldo Planta" value={`${(resumo.pendente / 1000).toFixed(1)}t`} color="var(--color-status-warning)" />
              </div>
            </div>

            <div className="card-glass p-4 sm:p-6">
              <h3 className="text-sm font-semibold mb-4" style={{ color: 'var(--color-text-primary)' }}>
                🚚 Farol da Expedição
              </h3>
              <div className="space-y-3">
                <StatRow label="No Prazo" value={stats.no_prazo} dot="ok" />
                <StatRow label="Próximo (≤30m)" value={stats.proximos} dot="warning" />
                <StatRow label="Atrasados" value={stats.atrasados} dot="danger" />
                <StatRow label="Concluídos" value={stats.concluidos} dot="done" />
                <hr className="border-white/5 my-2" />
                <StatRow label="Total de Cargas" value={stats.total} bold />
              </div>
            </div>
          </div>

          {/* AI Insights Canônico */}
          <div className="ai-panel p-4 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3.5">
              <h3 className="text-sm font-semibold flex items-center gap-2 m-0" style={{ color: 'var(--color-elis-teal)' }}>
                🤖 Síntese Executiva IA (Fonte Canônica)
                <span
                  className="text-[10px] px-2 py-0.5 rounded-full font-bold"
                  style={{ background: 'rgba(0,155,152,0.15)', color: 'var(--color-elis-teal)' }}
                >
                  {loadingInsights ? 'Analisando...' : 'Sincronizado'}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('open-ai'))}
                className="text-xs font-bold hover:underline text-left sm:text-right"
                style={{ color: 'var(--color-elis-teal)' }}
              >
                Abrir Copiloto Interativo →
              </button>
            </div>

            {insightsError && (
              <OperationalErrorAlert error={insightsError} onRetry={loadInsights} contextLabel="a síntese da IA" />
            )}

            {loadingInsights && !insights ? (
              <div className="p-4 rounded-xl flex items-center gap-3 text-xs animate-pulse" style={{ background: 'var(--color-surface-2)' }}>
                <span
                  className="w-3.5 h-3.5 rounded-full border-2 border-t-transparent animate-spin shrink-0"
                  style={{ borderColor: 'var(--color-elis-teal)', borderTopColor: 'transparent' }}
                />
                <span style={{ color: 'var(--color-text-muted)' }}>
                  Consolidando indicadores canônicos da data selecionada...
                </span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {insights.split('\n\n').map((paragraph, i) => {
                  const pText = paragraph.trim()
                  if (!pText) return null

                  let borderColor = 'var(--color-elis-teal)'
                  if (pText.includes('⚠️') || pText.includes('🔴') || pText.toLowerCase().includes('atras')) {
                    borderColor = 'var(--color-status-danger)'
                  } else if (pText.includes('⏰') || pText.includes('📦') || pText.includes('ℹ️') || pText.toLowerCase().includes('estoque')) {
                    borderColor = 'var(--color-status-warning)'
                  } else if (pText.includes('💰') || pText.includes('📈')) {
                    borderColor = 'var(--color-status-info)'
                  }

                  return (
                    <div
                      key={i}
                      className="p-3.5 rounded-lg transition-all"
                      style={{
                        background: 'var(--color-surface-2)',
                        border: '1px solid var(--border-subtle)',
                        borderLeft: `3px solid ${borderColor}`,
                      }}
                    >
                      <div className="text-xs sm:text-sm leading-relaxed whitespace-pre-line" style={{ color: 'var(--color-text-secondary)' }}>
                        {pText.split('**').map((part, j) =>
                          j % 2 === 1 ? (
                            <strong key={j} style={{ color: 'var(--color-text-primary)', fontWeight: 700 }}>
                              {part}
                            </strong>
                          ) : (
                            <span key={j}>{part}</span>
                          )
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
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
        {sub || 'Toque para detalhes'}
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
