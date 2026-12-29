import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import type { CSSProperties } from 'react'
import { apiFetch } from '../lib/supabase'
import { buildOperationalQuery, createRequestGuard } from '../lib/requestGuard'
import { AUTO_REFRESH_INTERVAL_MS } from '../hooks/useData'
import DatePicker from '../components/DatePicker'
import FilterBar from '../components/FilterBar'
import ClientModal from '../components/ClientModal'
import { OperationalErrorAlert, OperationalSyncBanner } from '../components/OperationalLoader'
import { getTodayBRTISO, useOperational } from '../contexts/OperationalContext'
import { exportToExcel } from '../lib/exportUtils'
import { useToast } from '../contexts/ToastContext'
import { useLanguage } from '../i18n/LanguageContext'
import type { TKey } from '../i18n/translations'

interface HistEntry {
  data: string
  entrada: number
  saida: number
  has_data?: boolean
  eficiencia: number | null
}

interface RankingEntry {
  cliente: string
  total: number
  concluidos: number
  atrasados: number
  taxa_atraso: number
}

interface MonthlyExpedition {
  id: string
  data: string
  cliente: string
  horario_planejado: string
  horario_real: string | null
  status: string
  peso_previsto_kg: number
  peso_expedido_kg: number
  turno?: string | null
  origem?: string | null
  observacoes?: string | null
}

type HistoryStatusKey = 'withinTime' | 'overdue' | 'nearLimit' | 'pending'

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}

export default function Historico() {
  const { t, locale } = useLanguage()
  const { selectedDate, setSelectedDate, selectedPlant, selectedPlantFilter } = useOperational()
  const [prodHist, setProdHist] = useState<HistEntry[]>([])
  const [ranking, setRanking] = useState<RankingEntry[]>([])
  const [expeditionHistory, setExpeditionHistory] = useState<MonthlyExpedition[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [mockIgnored, setMockIgnored] = useState(0)

  // Filters
  const [clienteFiltro, setClienteFiltro] = useState('todos')
  const [diaFiltro, setDiaFiltro] = useState<string>('todos')
  const [statusFiltro, setStatusFiltro] = useState<string>('todos')
  const [buscaClienteMes, setBuscaClienteMes] = useState('')
  const [visibleLimit, setVisibleLimit] = useState(30)
  const [selectedClient, setSelectedClient] = useState<string | null>(null)

  const guardRef = useRef(createRequestGuard())
  const hasLoadedOnceRef = useRef(false)
  const toast = useToast()

  const referenceDate = selectedDate || getTodayBRTISO()
  const historyMonth = referenceDate.slice(5, 7)
  const historyYear = referenceDate.slice(0, 4)

  // Reset day filter if user changes month/year
  useEffect(() => {
    if (diaFiltro !== 'todos' && !diaFiltro.startsWith(`${historyYear}-${historyMonth}`)) {
      setDiaFiltro('todos')
    }
  }, [diaFiltro, historyMonth, historyYear])

  // Reset pagination when monthly filters change
  useEffect(() => {
    setVisibleLimit(30)
  }, [diaFiltro, statusFiltro, buscaClienteMes, clienteFiltro, historyMonth, historyYear])

  const loadData = useCallback((silent = false) => {
    const token = guardRef.current.next()
    if (!silent || !hasLoadedOnceRef.current) {
      setLoading(true)
    }
    setError(null)
    const qs = buildOperationalQuery({ targetDate: selectedDate, planta: selectedPlantFilter })
    const monthlyQuery = new URLSearchParams({
      mes: String(Number(historyMonth)),
      ano: historyYear,
    })
    if (selectedPlantFilter) monthlyQuery.set('planta', selectedPlantFilter)
    Promise.all([
      apiFetch<{ data: { diario: HistEntry[]; registros_mock_ignorados?: number } }>(`/producao/historico${qs}`, { signal: token.signal }),
      apiFetch<{ data: RankingEntry[] }>(`/expedicao/ranking${qs}`, { signal: token.signal }),
      apiFetch<{ data: MonthlyExpedition[] }>(`/expedicao/historico?${monthlyQuery.toString()}`, { signal: token.signal }),
    ])
      .then(([prod, rank, expeditions]) => {
        if (!token.isLatest()) return
        setProdHist(prod.data.diario || [])
        setMockIgnored(prod.data.registros_mock_ignorados || 0)
        setRanking(rank.data || [])
        setExpeditionHistory(expeditions.data || [])
        hasLoadedOnceRef.current = true
      })
      .catch(e => {
        if (isAbortError(e) || !token.isLatest()) return
        setProdHist([])
        setRanking([])
        setExpeditionHistory([])
        setError(e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        if (token.isLatest()) setLoading(false)
      })
  }, [selectedDate, selectedPlantFilter, historyMonth, historyYear])

  useEffect(() => {
    const guard = guardRef.current
    hasLoadedOnceRef.current = false
    loadData(false)
    const refreshSilent = () => {
      if (!document.hidden) loadData(true)
    }
    const interval = setInterval(refreshSilent, AUTO_REFRESH_INTERVAL_MS)
    window.addEventListener('data-refresh', refreshSilent)
    document.addEventListener('visibilitychange', refreshSilent)
    return () => {
      guard.abort()
      clearInterval(interval)
      window.removeEventListener('data-refresh', refreshSilent)
      document.removeEventListener('visibilitychange', refreshSilent)
    }
  }, [loadData])

  const filteredRanking = ranking.filter(r => clienteFiltro === 'todos' || r.cliente === clienteFiltro)

  // Available days in the loaded month with counts, sorted newest first
  const availableDays = useMemo(() => {
    const counts = new Map<string, number>()
    for (const row of expeditionHistory) {
      const d = (row.data || '').slice(0, 10)
      if (d) counts.set(d, (counts.get(d) || 0) + 1)
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([day, count]) => ({ day, count }))
  }, [expeditionHistory])

  // Filtered monthly shipments (Day + Status + Client Search + Contract dropdown)
  const filteredMonthly = useMemo(() => {
    const q = buscaClienteMes.trim().toLowerCase()
    return expeditionHistory.filter(row => {
      const dayIso = (row.data || '').slice(0, 10)
      if (diaFiltro !== 'todos' && dayIso !== diaFiltro) return false
      if (clienteFiltro !== 'todos' && row.cliente !== clienteFiltro) return false
      if (q && !row.cliente.toLowerCase().includes(q)) return false
      if (statusFiltro !== 'todos') {
        const stKey = classifyHistoryStatus(row)
        if (statusFiltro === 'withinTime' && stKey !== 'withinTime') return false
        if (statusFiltro === 'overdue' && stKey !== 'overdue') return false
        if (statusFiltro === 'pending' && stKey !== 'pending' && stKey !== 'nearLimit') return false
      }
      return true
    })
  }, [expeditionHistory, diaFiltro, clienteFiltro, buscaClienteMes, statusFiltro])

  // Monthly / Filtered KPI summary
  const monthlyStats = useMemo(() => {
    let withinTime = 0
    let overdue = 0
    let pesoPrevisto = 0
    let pesoExpedido = 0
    for (const row of filteredMonthly) {
      const stKey = classifyHistoryStatus(row)
      if (stKey === 'withinTime') withinTime += 1
      else if (stKey === 'overdue') overdue += 1
      pesoPrevisto += Number(row.peso_previsto_kg || 0)
      pesoExpedido += Number(row.peso_expedido_kg || 0)
    }
    const total = filteredMonthly.length
    const slaPct = total > 0 ? ((total - overdue) / total) * 100 : null
    return { total, withinTime, overdue, slaPct, pesoPrevisto, pesoExpedido }
  }, [filteredMonthly])

  const visibleMonthly = filteredMonthly.slice(0, visibleLimit)

  return (
    <div className="space-y-5 sm:space-y-6" style={{ animation: 'var(--animate-in)' }} id="historico-view">
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 mb-1">
        <div>
          <h1 className="text-base sm:text-xl font-bold m-0" style={{ color: 'var(--color-text-primary)' }}>
            📈 {t('hist.title')}
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
            {selectedPlant.name} ({selectedPlant.uf}) • {t('hist.subtitle')} {selectedDate ? formatHistoryDate(selectedDate, locale) : t('common.today')} • {t('hist.canonicalSource')}
          </p>
        </div>

        <div className="w-full lg:w-auto flex flex-wrap items-center gap-2">
          <DatePicker value={selectedDate} onChange={setSelectedDate} />
          <FilterBar
            filters={[
              {
                key: 'cliente',
                label: t('hist.contract'),
                value: clienteFiltro,
                onChange: setClienteFiltro,
                options: [
                  { value: 'todos', label: t('hist.allClients') },
                  ...ranking.map(r => ({ value: r.cliente, label: r.cliente })),
                ],
              },
            ]}
          />
          <button
            type="button"
            onClick={() => {
              exportToExcel(
                filteredRanking.map((r, i) => ({
                  Posicao: i + 1,
                  Cliente: r.cliente,
                  Total_Viagens_30d: r.total,
                  Concluidas: r.concluidos,
                  Atrasos: r.atrasados,
                  Taxa_Atraso_pct: Number(r.taxa_atraso),
                })),
                `ranking_sla_30dias_${selectedDate || 'hoje'}.xlsx`,
                'Ranking_30d'
              )
              toast.info(t('hist.exported'), t('hist.exportedBody'))
            }}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold text-center whitespace-nowrap"
            style={{
              background: 'var(--color-surface-2)',
              color: 'var(--color-text-secondary)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            📊 {t('exp.exportXlsx')}
          </button>
        </div>
      </div>

      <OperationalSyncBanner loading={loading} moduleName="o Histórico de 30 dias" />
      <OperationalErrorAlert error={error} onRetry={() => loadData(false)} contextLabel="o histórico mensal" />

      {!loading && mockIgnored > 0 && (
        <div
          className="rounded-xl px-3.5 py-2 text-xs"
          style={{
            background: 'rgba(245, 158, 11, 0.10)',
            border: '1px solid rgba(245, 158, 11, 0.28)',
            color: 'var(--color-text-secondary)',
          }}
        >
          ℹ️ <strong>{mockIgnored}</strong> {t('hist.mockExcluded')} <code className="font-mono">mock</code> {t('hist.mockExcludedEnd')}
        </div>
      )}

      {/* 30-Day Efficiency Chart */}
      <div className="card-glass p-4 sm:p-6 overflow-hidden">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-6 sm:mb-8 gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold flex items-center gap-2 m-0" style={{ color: 'var(--color-text-primary)' }}>
              ⚡ {t('hist.dailyEfficiency')}
            </h3>
            <p className="text-xs mt-1" style={{ color: 'var(--color-text-muted)' }}>
              {t('hist.formula')}
            </p>
          </div>
          <div
            className="flex flex-wrap gap-3 sm:gap-4 text-[11px] sm:text-xs font-mono p-2 rounded-lg"
            style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
          >
            <div className="flex items-center gap-1.5">
              <div className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--color-verde-sustentavel)' }} />
              <span style={{ color: 'var(--color-text-secondary)' }}>{t('hist.goal94')}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--color-status-danger)' }} />
              <span style={{ color: 'var(--color-text-secondary)' }}>{t('hist.below')}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--color-surface-3)' }} />
              <span style={{ color: 'var(--color-text-secondary)' }}>{t('hist.noData')}</span>
            </div>
          </div>
        </div>

        <p className="xl:hidden text-[11px] font-mono mb-2 text-center" style={{ color: 'var(--color-text-muted)' }}>
          {t('hist.scroll')}
        </p>

        {loading ? (
          <div className="flex flex-col items-center justify-center h-64 sm:h-72 space-y-4">
            <div className="w-8 h-8 border-4 border-[#009B98] border-t-transparent rounded-full animate-spin" />
            <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>
              {t('hist.loading')}
            </p>
          </div>
        ) : (
          <div className="relative h-64 sm:h-72 mt-6 sm:mt-8 ml-8 sm:ml-10">
            <div className="absolute top-0 bottom-8 left-0 right-0 z-0 pointer-events-none">
              <div className="absolute w-full border-b border-dashed opacity-20" style={{ top: '0%', borderColor: 'var(--color-text-muted)' }}>
                <span className="absolute -top-2 -left-8 sm:-left-10 text-[9px] sm:text-[10px] font-mono" style={{ color: 'var(--color-text-muted)' }}>100%</span>
              </div>
              <div className="absolute w-full border-b border-dashed opacity-20" style={{ top: '50%', borderColor: 'var(--color-text-muted)' }}>
                <span className="absolute -top-2 -left-7 sm:-left-8 text-[9px] sm:text-[10px] font-mono" style={{ color: 'var(--color-text-muted)' }}>50%</span>
              </div>
              <div className="absolute w-full border-b border-solid opacity-30" style={{ top: '100%', borderColor: 'var(--color-text-muted)' }}>
                <span className="absolute -top-2 -left-5 sm:-left-6 text-[9px] sm:text-[10px] font-mono" style={{ color: 'var(--color-text-muted)' }}>0%</span>
              </div>
              <div className="absolute w-full border-b-2 border-dashed z-0" style={{ top: '6%', borderColor: 'var(--color-status-danger)', opacity: 0.6 }}>
                <span
                  className="absolute -top-3 right-0 text-[9px] sm:text-[10px] font-bold px-2 py-0.5 rounded-full backdrop-blur-md"
                  style={{
                    background: 'rgba(239, 68, 68, 0.15)',
                    color: 'var(--color-status-danger)',
                    border: '1px solid rgba(239,68,68,0.3)',
                  }}
                >
                  {t('hist.goalLabel')}
                </span>
              </div>
            </div>

            <div className="absolute top-0 bottom-0 left-0 right-0 flex items-end gap-2 sm:gap-3 overflow-x-auto overflow-y-visible z-10 pb-1">
              {prodHist.map((d, i) => {
                const hasData = Boolean(d.has_data && d.eficiencia !== null)
                const ef = hasData ? Number(d.eficiencia) : 0
                const h = hasData ? Math.min(100, Math.max(4, ef)) : 0
                const hitMeta = hasData && ef >= 94
                const isFilteredDay = diaFiltro === d.data
                const color = !hasData
                  ? 'var(--color-text-muted)'
                  : hitMeta
                  ? 'var(--color-verde-sustentavel)'
                  : 'var(--color-status-danger)'

                return (
                  <div
                    key={d.data || i}
                    onClick={() => {
                      if (d.data?.startsWith(`${historyYear}-${historyMonth}`)) {
                        setDiaFiltro(prev => (prev === d.data ? 'todos' : d.data))
                      }
                    }}
                    className="flex flex-col items-center flex-shrink-0 group h-full justify-end relative"
                    style={{ width: '36px' }}
                  >
                    <div className="opacity-0 group-hover:opacity-100 transition-all duration-200 absolute bottom-[calc(100%+2px)] bg-black/90 text-white text-[11px] py-2 px-3 rounded-xl whitespace-nowrap pointer-events-none z-50 shadow-2xl border border-white/10 flex flex-col items-center backdrop-blur-md">
                      <span className="font-extrabold text-sm mb-1" style={{ color }}>
                        {hasData ? `${ef.toFixed(1)}%` : t('hist.noData')}
                      </span>
                      <span className="text-gray-300 font-medium mb-1">{formatHistoryDate(d.data, locale)}</span>
                      <div className="flex gap-2 text-[10px] bg-white/5 rounded px-2 py-0.5 border border-white/5">
                        <span className="text-gray-400">{t('hist.inputShort')} <strong className="text-white">{Math.round(d.entrada)}kg</strong></span>
                        <span className="text-gray-400">{t('hist.outputShort')} <strong className="text-white">{Math.round(d.saida)}kg</strong></span>
                      </div>
                    </div>

                    <div className="w-full relative flex items-end justify-center" style={{ height: 'calc(100% - 2rem)' }}>
                      {hasData ? (
                        <div
                          className="w-[82%] rounded-t-md transition-all duration-300 ease-out group-hover:brightness-125 cursor-pointer"
                          style={{
                            height: `${h}%`,
                            outline: isFilteredDay ? '2px solid #FACC15' : undefined,
                            background: hitMeta
                              ? 'linear-gradient(to top, var(--color-verde-sustentavel-dark), var(--color-verde-sustentavel))'
                              : 'linear-gradient(to top, #991b1b, var(--color-status-danger))',
                          }}
                        />
                      ) : (
                        <div
                          className="w-[82%] h-2 rounded-sm border border-dashed"
                          style={{ borderColor: 'var(--border-subtle)', background: 'var(--color-surface-2)' }}
                          title={t('hist.noData')}
                        />
                      )}
                    </div>

                    <span
                      className="text-[9px] sm:text-[10px] font-mono h-8 flex items-center justify-center"
                      style={{
                        color: isFilteredDay ? '#FACC15' : 'var(--color-text-muted)',
                        fontWeight: isFilteredDay ? 800 : 500,
                      }}
                    >
                      {formatShortHistoryDate(d.data, locale)}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* ═══════════ Redesigned Monthly Expedition Ledger + Day Filter ═══════════ */}
      <div className="card-glass overflow-hidden">
        {/* Header + Interactive Filter Controls */}
        <div className="p-3.5 sm:p-5 border-b border-white/5 space-y-3.5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-bold m-0 flex items-center gap-2 flex-wrap" style={{ color: 'var(--color-text-primary)' }}>
                <span>🗓️ {t('hist.monthlyShipments')} — {historyMonth}/{historyYear}</span>
                {diaFiltro !== 'todos' && (
                  <span
                    className="text-[11px] font-mono px-2.5 py-0.5 rounded-full font-bold"
                    style={{ background: 'rgba(0, 155, 152, 0.16)', color: 'var(--color-elis-teal)' }}
                  >
                    📅 {formatHistoryDate(diaFiltro, locale)}
                  </span>
                )}
              </h3>
              <p className="text-xs mt-1 mb-0" style={{ color: 'var(--color-text-muted)' }}>
                {t('hist.monthlyDescription')}
              </p>
            </div>

            <button
              type="button"
              disabled={filteredMonthly.length === 0}
              onClick={() => {
                exportToExcel(
                  filteredMonthly.map(row => ({
                    Data: formatHistoryDate(row.data, locale),
                    Cliente: row.cliente,
                    Planejado: row.horario_planejado?.slice(0, 5) || '',
                    Saida_Real: row.horario_real?.slice(0, 5) || '',
                    Status_SLA: getHistoryStatusLabel(row, t),
                    Previsto_kg: Number(row.peso_previsto_kg || 0),
                    Expedido_kg: Number(row.peso_expedido_kg || 0),
                  })),
                  `historico_expedicao_${diaFiltro !== 'todos' ? diaFiltro : `${historyYear}_${historyMonth}`}.xlsx`,
                  'Historico_Mensal'
                )
                toast.info(t('hist.exported'), t('hist.exportedBody'))
              }}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap self-start md:self-auto disabled:opacity-40"
              style={{
                background: 'var(--color-surface-2)',
                color: 'var(--color-text-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              📊 {t('hist.exportMonthXlsx')} ({filteredMonthly.length})
            </button>
          </div>

          {/* Filter Toolbar: Day Selector + Selected Day Quick Chip + Status Chips + Client Search */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-2.5 items-center">
            {/* 1. Day of Month Filter */}
            <div className="xl:col-span-4 flex items-center gap-2">
              <div className="relative flex-1">
                <select
                  aria-label={t('hist.dayFilter')}
                  value={diaFiltro}
                  onChange={e => setDiaFiltro(e.target.value)}
                  className="w-full h-9 pl-3 pr-8 rounded-xl text-xs font-semibold outline-none cursor-pointer"
                  style={{
                    background: 'var(--color-surface-2)',
                    color: 'var(--color-text-primary)',
                    border: `1px solid ${diaFiltro !== 'todos' ? 'var(--color-elis-teal)' : 'var(--border-subtle)'}`,
                  }}
                >
                  <option value="todos">📅 {t('hist.allDays')} ({expeditionHistory.length})</option>
                  {availableDays.map(d => (
                    <option key={d.day} value={d.day}>
                      📅 {formatHistoryDate(d.day, locale)} ({d.count} viagens)
                    </option>
                  ))}
                </select>
              </div>

              {availableDays.some(d => d.day === referenceDate) && (
                <button
                  type="button"
                  onClick={() => setDiaFiltro(prev => (prev === referenceDate ? 'todos' : referenceDate))}
                  className="h-9 px-3 rounded-xl text-[11px] font-bold whitespace-nowrap shrink-0 transition-all"
                  style={{
                    background: diaFiltro === referenceDate ? 'var(--color-elis-teal)' : 'var(--color-surface-2)',
                    color: diaFiltro === referenceDate ? '#fff' : 'var(--color-text-secondary)',
                    border: `1px solid ${diaFiltro === referenceDate ? 'var(--color-elis-teal)' : 'var(--border-subtle)'}`,
                  }}
                  title={t('hist.onlySelectedDay')}
                >
                  🎯 {formatShortHistoryDate(referenceDate, locale)}
                </button>
              )}
            </div>

            {/* 2. Status SLA Quick Pills */}
            <div className="xl:col-span-5 flex items-center gap-1.5 overflow-x-auto py-0.5">
              {[
                { id: 'todos', label: t('common.all') },
                { id: 'withinTime', label: `🟢 ${t('status.withinTime')}` },
                { id: 'overdue', label: `🔴 ${t('status.overdue')}` },
                { id: 'pending', label: `⏳ ${t('status.pending')}` },
              ].map(pill => {
                const active = statusFiltro === pill.id
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setStatusFiltro(pill.id)}
                    className="h-9 px-3 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all"
                    style={{
                      background: active ? 'rgba(0, 155, 152, 0.16)' : 'var(--color-surface-2)',
                      color: active ? 'var(--color-elis-teal)' : 'var(--color-text-secondary)',
                      border: `1px solid ${active ? 'var(--color-elis-teal)' : 'var(--border-subtle)'}`,
                    }}
                  >
                    {pill.label}
                  </button>
                )
              })}
            </div>

            {/* 3. Instant Client Search */}
            <div className="sm:col-span-2 xl:col-span-3 relative">
              <input
                type="search"
                value={buscaClienteMes}
                onChange={e => setBuscaClienteMes(e.target.value)}
                placeholder={`🔍 ${t('hist.searchClientPh')}`}
                className="w-full h-9 px-3 rounded-xl text-xs outline-none"
                style={{
                  background: 'var(--color-surface-2)',
                  color: 'var(--color-text-primary)',
                  border: '1px solid var(--border-subtle)',
                }}
              />
            </div>
          </div>

          {/* 4 Summary Mini-KPIs for Current Selection */}
          {!loading && expeditionHistory.length > 0 && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
              <div className="p-3 rounded-xl" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}>
                <span className="text-[10px] uppercase font-bold block" style={{ color: 'var(--color-text-muted)' }}>
                  {t('hist.totalTrips')}
                </span>
                <strong className="font-mono text-lg sm:text-xl font-extrabold" style={{ color: 'var(--color-text-primary)' }}>
                  {monthlyStats.total.toLocaleString(locale)}
                </strong>
              </div>

              <div className="p-3 rounded-xl" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}>
                <span className="text-[10px] uppercase font-bold block" style={{ color: 'var(--color-text-muted)' }}>
                  {t('hist.slaCompliance')}
                </span>
                <strong
                  className="font-mono text-lg sm:text-xl font-extrabold"
                  style={{
                    color:
                      monthlyStats.slaPct === null
                        ? 'var(--color-text-muted)'
                        : monthlyStats.slaPct >= 90
                        ? 'var(--color-status-ok)'
                        : 'var(--color-status-warning)',
                  }}
                >
                  {monthlyStats.slaPct !== null ? `${monthlyStats.slaPct.toFixed(1)}%` : '—'}
                </strong>
                <span className="text-[10px] font-mono ml-1.5" style={{ color: 'var(--color-text-muted)' }}>
                  ({monthlyStats.withinTime})
                </span>
              </div>

              <div className="p-3 rounded-xl" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}>
                <span className="text-[10px] uppercase font-bold block" style={{ color: 'var(--color-text-muted)' }}>
                  {t('hist.delayed')}
                </span>
                <strong
                  className="font-mono text-lg sm:text-xl font-extrabold"
                  style={{ color: monthlyStats.overdue > 0 ? 'var(--color-status-danger)' : 'var(--color-status-ok)' }}
                >
                  {monthlyStats.overdue.toLocaleString(locale)}
                </strong>
              </div>

              <div className="p-3 rounded-xl" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}>
                <span className="text-[10px] uppercase font-bold block" style={{ color: 'var(--color-text-muted)' }}>
                  {t('hist.shippedVolume')}
                </span>
                <strong className="font-mono text-lg sm:text-xl font-extrabold" style={{ color: 'var(--color-elis-teal)' }}>
                  {(monthlyStats.pesoExpedido / 1000).toFixed(1)} t
                </strong>
                <span className="text-[10px] font-mono ml-1.5" style={{ color: 'var(--color-text-muted)' }}>
                  / {(monthlyStats.pesoPrevisto / 1000).toFixed(1)}t
                </span>
              </div>
            </div>
          )}
        </div>

        {loading ? (
          <p className="text-center py-8 text-xs" style={{ color: 'var(--color-text-muted)' }}>{t('hist.loadingMonth')}</p>
        ) : filteredMonthly.length === 0 ? (
          <div className="text-center py-10 px-4 space-y-2">
            <p className="text-xs font-medium m-0" style={{ color: 'var(--color-text-muted)' }}>
              {t('hist.noMonthShipments')}
            </p>
            {(diaFiltro !== 'todos' || statusFiltro !== 'todos' || buscaClienteMes || clienteFiltro !== 'todos') && (
              <button
                type="button"
                onClick={() => {
                  setDiaFiltro('todos')
                  setStatusFiltro('todos')
                  setBuscaClienteMes('')
                  setClienteFiltro('todos')
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-bold text-white"
                style={{ background: 'var(--color-elis-teal)' }}
              >
                Limpar filtros do mês
              </button>
            )}
          </div>
        ) : (
          <>
            {/* MOBILE CARD VIEW (< 768px) */}
            <div className="md:hidden divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {visibleMonthly.map(row => {
                const stKey = classifyHistoryStatus(row)
                const statusLabel = getHistoryStatusLabel(row, t)
                const prevKg = Number(row.peso_previsto_kg || 0)
                const expKg = Number(row.peso_expedido_kg || 0)
                return (
                  <div
                    key={row.id}
                    className="p-3.5 space-y-2"
                    style={{
                      borderLeft:
                        stKey === 'overdue'
                          ? '3px solid var(--color-status-danger)'
                          : stKey === 'withinTime'
                          ? '3px solid var(--color-status-ok)'
                          : '3px solid transparent',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => setSelectedClient(row.cliente)}
                          className="font-bold text-sm text-left hover:underline leading-snug block truncate"
                          style={{ color: 'var(--color-text-primary)' }}
                        >
                          {row.cliente}
                        </button>
                        <span className="text-[11px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
                          📅 {formatHistoryDate(row.data, locale)}
                        </span>
                      </div>
                      <span className="status-badge shrink-0" style={statusBadgeStyle(stKey)}>
                        {statusDotEmoji(stKey)} {statusLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl text-center text-xs" style={{ background: 'var(--color-surface-2)' }}>
                      <div>
                        <span className="text-[10px] block" style={{ color: 'var(--color-text-muted)' }}>{t('hist.planned')}</span>
                        <strong className="font-mono">{row.horario_planejado?.slice(0, 5) || '—'}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] block" style={{ color: 'var(--color-text-muted)' }}>{t('hist.actual')}</span>
                        <strong className="font-mono" style={{ color: row.horario_real ? 'var(--color-elis-teal)' : 'var(--color-text-muted)' }}>
                          {row.horario_real?.slice(0, 5) || '—'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] block" style={{ color: 'var(--color-text-muted)' }}>{t('hist.shippedKg')}</span>
                        <strong className="font-mono">{expKg.toLocaleString(locale)} / {prevKg.toLocaleString(locale)}</strong>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* DESKTOP TABLE VIEW (>= 768px) */}
            <div className="hidden md:block overflow-auto" style={{ maxHeight: '480px' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('hist.date')}</th>
                    <th>{t('hist.client')}</th>
                    <th>{t('hist.planned')}</th>
                    <th>{t('hist.actual')}</th>
                    <th>{t('hist.status')}</th>
                    <th>{t('hist.plannedKg')}</th>
                    <th>{t('hist.shippedKg')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleMonthly.map(row => {
                    const stKey = classifyHistoryStatus(row)
                    const statusLabel = getHistoryStatusLabel(row, t)
                    const prevKg = Number(row.peso_previsto_kg || 0)
                    const expKg = Number(row.peso_expedido_kg || 0)
                    const pctWeight = prevKg > 0 ? Math.min(100, Math.round((expKg / prevKg) * 100)) : 0
                    return (
                      <tr
                        key={row.id}
                        style={{
                          borderLeft:
                            stKey === 'overdue'
                              ? '3px solid var(--color-status-danger)'
                              : stKey === 'withinTime'
                              ? '3px solid var(--color-status-ok)'
                              : '3px solid transparent',
                        }}
                      >
                        <td className="font-mono whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setDiaFiltro(prev => (prev === row.data.slice(0, 10) ? 'todos' : row.data.slice(0, 10)))}
                            className="hover:underline font-semibold"
                            style={{ color: 'var(--color-text-secondary)' }}
                            title="Filtrar este dia"
                          >
                            {formatHistoryDate(row.data, locale)}
                          </button>
                        </td>
                        <td className="font-medium">
                          <button
                            type="button"
                            onClick={() => setSelectedClient(row.cliente)}
                            className="font-bold hover:underline text-left"
                            style={{ color: 'var(--color-text-primary)' }}
                          >
                            {row.cliente}
                          </button>
                        </td>
                        <td className="font-mono">{row.horario_planejado?.slice(0, 5) || '—'}</td>
                        <td
                          className="font-mono font-semibold"
                          style={{ color: row.horario_real ? 'var(--color-elis-teal)' : 'var(--color-text-muted)' }}
                        >
                          {row.horario_real?.slice(0, 5) || '—'}
                        </td>
                        <td>
                          <span className="status-badge whitespace-nowrap" style={statusBadgeStyle(stKey)}>
                            {statusDotEmoji(stKey)} {statusLabel}
                          </span>
                        </td>
                        <td className="font-mono">{prevKg.toLocaleString(locale)}</td>
                        <td style={{ minWidth: '135px' }}>
                          <div className="flex items-center justify-between gap-2 font-mono text-xs mb-1">
                            <strong>{expKg.toLocaleString(locale)}</strong>
                            <span className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
                              {pctWeight}%
                            </span>
                          </div>
                          <div className="progress-track" style={{ height: '6px' }}>
                            <div
                              className={`progress-fill ${pctWeight >= 94 ? 'meta-ok' : ''}`}
                              style={{
                                width: `${pctWeight}%`,
                                height: '100%',
                                borderRadius: '4px',
                                background:
                                  pctWeight >= 94
                                    ? 'var(--color-status-ok)'
                                    : pctWeight > 0
                                    ? 'var(--color-elis-teal)'
                                    : 'transparent',
                              }}
                            />
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Clean Pagination Footer */}
            {filteredMonthly.length > visibleLimit && (
              <div
                className="p-3.5 border-t flex flex-wrap items-center justify-between gap-2 text-xs"
                style={{ borderColor: 'var(--border-subtle)', background: 'var(--color-surface-2)' }}
              >
                <span style={{ color: 'var(--color-text-muted)' }}>
                  Exibindo <strong>{visibleMonthly.length}</strong> de <strong>{filteredMonthly.length}</strong> expedições filtradas
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit(prev => prev + 30)}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-white"
                    style={{ background: 'var(--color-elis-teal)' }}
                  >
                    + Ver mais 30
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleLimit(filteredMonthly.length)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold"
                    style={{
                      background: 'var(--color-surface-3)',
                      color: 'var(--color-text-secondary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    Mostrar todas ({filteredMonthly.length})
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Ranking 30 Dias */}
      <div className="card-glass overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-white/5">
          <h3 className="text-sm font-semibold m-0" style={{ color: 'var(--color-text-secondary)' }}>
            🏆 {t('hist.ranking')}
          </h3>
        </div>

        {/* MOBILE */}
        <div className="md:hidden divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
          {loading ? (
            <div className="text-center py-6 text-xs" style={{ color: 'var(--color-text-muted)' }}>{t('hist.loadingRanking')}</div>
          ) : filteredRanking.length === 0 ? (
            <div className="text-center py-6 text-xs" style={{ color: 'var(--color-text-muted)' }}>{t('hist.noRecentShipments')}</div>
          ) : (
            filteredRanking.map((r, i) => {
              const taxa = Number(r.taxa_atraso) || 0
              const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}`
              return (
                <div key={r.cliente} className="p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-bold text-sm shrink-0" style={{ color: i < 3 ? 'var(--color-status-danger)' : 'var(--color-text-muted)' }}>
                        {medal}
                      </span>
                      <button onClick={() => setSelectedClient(r.cliente)} className="font-bold text-sm hover:underline text-left truncate" style={{ color: 'var(--color-text-primary)' }}>
                        {r.cliente}
                      </button>
                    </div>
                    <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded-full shrink-0" style={{ background: taxa > 20 ? 'rgba(239,68,68,0.14)' : 'var(--color-surface-2)', color: taxa > 20 ? 'var(--color-status-danger)' : 'var(--color-text-secondary)' }}>
                      {taxa.toFixed(1)}% {t('hist.delayRate')}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 p-2 rounded-xl text-center text-xs" style={{ background: 'var(--color-surface-2)' }}>
                    <div><span className="text-[10px] block" style={{ color: 'var(--color-text-muted)' }}>{t('hist.trips')}</span><strong className="font-mono">{r.total}</strong></div>
                    <div><span className="text-[10px] block" style={{ color: 'var(--color-text-muted)' }}>{t('hist.delayed')}</span><strong className="font-mono" style={{ color: Number(r.atrasados) > 0 ? 'var(--color-status-danger)' : 'var(--color-text-muted)' }}>{r.atrasados}</strong></div>
                    <div><span className="text-[10px] block" style={{ color: 'var(--color-text-muted)' }}>{t('hist.completed')}</span><strong className="font-mono" style={{ color: 'var(--color-status-ok)' }}>{r.concluidos}</strong></div>
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* DESKTOP */}
        <div className="hidden md:block overflow-auto" style={{ maxHeight: '420px' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>{t('hist.client')}</th>
                <th>{t('hist.totalTrips')}</th>
                <th>{t('hist.delayed')}</th>
                <th>{t('hist.completed')}</th>
                <th>{t('hist.delayRateHeader')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="text-center py-6" style={{ color: 'var(--color-text-muted)' }}>{t('hist.loadingRanking')}</td></tr>
              ) : filteredRanking.length === 0 ? (
                <tr><td colSpan={6} className="text-center py-6" style={{ color: 'var(--color-text-muted)' }}>{t('hist.noRecentShipments')}</td></tr>
              ) : (
                filteredRanking.map((r, i) => {
                  const taxa = Number(r.taxa_atraso) || 0
                  return (
                    <tr key={r.cliente} className="hover:bg-white/5 transition-colors">
                      <td className="font-mono font-bold" style={{ color: i < 3 ? 'var(--color-status-danger)' : 'var(--color-text-muted)' }}>
                        {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}`}
                      </td>
                      <td className="font-medium">
                        <button onClick={() => setSelectedClient(r.cliente)} className="font-bold hover:underline text-left" style={{ color: 'var(--color-text-primary)' }}>
                          {r.cliente}
                        </button>
                      </td>
                      <td className="font-mono">{r.total}</td>
                      <td className="font-mono" style={{ color: Number(r.atrasados) > 0 ? 'var(--color-status-danger)' : 'var(--color-text-muted)' }}>{r.atrasados}</td>
                      <td className="font-mono" style={{ color: 'var(--color-status-ok)' }}>{r.concluidos}</td>
                      <td>
                        <span className="font-mono font-bold" style={{ color: taxa > 20 ? 'var(--color-status-danger)' : 'var(--color-text-secondary)' }}>
                          {taxa.toFixed(1)}%
                        </span>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedClient && <ClientModal clienteNome={selectedClient} onClose={() => setSelectedClient(null)} />}
    </div>
  )
}

function classifyHistoryStatus(row: MonthlyExpedition): HistoryStatusKey {
  if (row.status === 'concluido') {
    if (!row.horario_real || !row.horario_planejado) return 'withinTime'
    return row.horario_real.slice(0, 5) <= row.horario_planejado.slice(0, 5)
      ? 'withinTime'
      : 'overdue'
  }
  if (row.status === 'atrasado') return 'overdue'
  if (row.status === 'proximo') return 'nearLimit'
  return 'pending'
}

function getHistoryStatusLabel(row: MonthlyExpedition, t: (key: TKey) => string): string {
  const key = classifyHistoryStatus(row)
  if (key === 'withinTime') return t('status.withinTime')
  if (key === 'overdue') return t('status.overdue')
  if (key === 'nearLimit') return t('status.nearLimit')
  return t('status.pending')
}

function statusDotEmoji(key: HistoryStatusKey): string {
  if (key === 'withinTime') return '🟢'
  if (key === 'overdue') return '🔴'
  if (key === 'nearLimit') return '🟡'
  return '⏳'
}

function statusBadgeStyle(key: HistoryStatusKey): CSSProperties {
  if (key === 'withinTime') {
    return {
      color: 'var(--color-status-ok)',
      background: 'rgba(16, 185, 129, 0.12)',
      border: '1px solid rgba(16, 185, 129, 0.28)',
    }
  }
  if (key === 'overdue') {
    return {
      color: 'var(--color-status-danger)',
      background: 'rgba(239, 68, 68, 0.12)',
      border: '1px solid rgba(239, 68, 68, 0.28)',
    }
  }
  if (key === 'nearLimit') {
    return {
      color: 'var(--color-status-warning)',
      background: 'rgba(245, 158, 11, 0.12)',
      border: '1px solid rgba(245, 158, 11, 0.28)',
    }
  }
  return {
    color: 'var(--color-status-info)',
    background: 'rgba(59, 130, 246, 0.12)',
    border: '1px solid rgba(59, 130, 246, 0.25)',
  }
}

function formatHistoryDate(value: string, locale: string): string {
  const [year, month, day] = value.slice(0, 10).split('-')
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(Number(year), Number(month) - 1, Number(day))))
}

function formatShortHistoryDate(value: string, locale: string): string {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)))
}
