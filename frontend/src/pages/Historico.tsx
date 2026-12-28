import { useState, useEffect, useCallback, useRef } from 'react'
import type { CSSProperties } from 'react'
import { apiFetch } from '../lib/supabase'
import { buildOperationalQuery, createRequestGuard } from '../lib/requestGuard'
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
  origem?: string | null
  observacoes?: string | null
}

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
  const [clienteFiltro, setClienteFiltro] = useState('todos')
  const [selectedClient, setSelectedClient] = useState<string | null>(null)
  const guardRef = useRef(createRequestGuard())
  const toast = useToast()
  const referenceDate = selectedDate || getTodayBRTISO()
  const historyMonth = referenceDate.slice(5, 7)
  const historyYear = referenceDate.slice(0, 4)

  const loadData = useCallback(() => {
    const token = guardRef.current.next()
    setLoading(true)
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
    loadData()
    window.addEventListener('data-refresh', loadData)
    return () => {
      guard.abort()
      window.removeEventListener('data-refresh', loadData)
    }
  }, [loadData])

  const filteredRanking = ranking.filter(r => clienteFiltro === 'todos' || r.cliente === clienteFiltro)

  return (
    <div className="space-y-5 sm:space-y-6" style={{ animation: 'var(--animate-in)' }} id="historico-view">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 mb-1">
        <div>
          <h1 className="text-lg sm:text-xl font-bold m-0" style={{ color: 'var(--color-text-primary)' }}>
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
      <OperationalErrorAlert error={error} onRetry={loadData} contextLabel="o histórico mensal" />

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

      {/* Efficiency chart */}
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
                const color = !hasData
                  ? 'var(--color-text-muted)'
                  : hitMeta
                  ? 'var(--color-verde-sustentavel)'
                  : 'var(--color-status-danger)'

                return (
                  <div key={d.data || i} className="flex flex-col items-center flex-shrink-0 group h-full justify-end relative" style={{ width: '36px' }}>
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

                    <span className="text-[9px] sm:text-[10px] font-mono h-8 flex items-center justify-center" style={{ color: 'var(--color-text-muted)' }}>
                      {formatShortHistoryDate(d.data, locale)}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* Full monthly expedition ledger */}
      <div className="card-glass overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-white/5">
          <h3 className="text-sm font-semibold m-0" style={{ color: 'var(--color-text-secondary)' }}>
            🗓️ {t('hist.monthlyShipments')} — {historyMonth}/{historyYear}
          </h3>
          <p className="text-xs mt-1 mb-0" style={{ color: 'var(--color-text-muted)' }}>
            {t('hist.monthlyDescription')}
          </p>
        </div>

        {loading ? (
          <p className="text-center py-6 text-xs" style={{ color: 'var(--color-text-muted)' }}>{t('hist.loadingMonth')}</p>
        ) : expeditionHistory.length === 0 ? (
          <p className="text-center py-6 text-xs" style={{ color: 'var(--color-text-muted)' }}>{t('hist.noMonthShipments')}</p>
        ) : (
          <>
            <div className="md:hidden divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {expeditionHistory.map(row => {
                const status = getHistoryStatus(row, t)
                return (
                  <div key={row.id} className="p-3.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <strong className="text-xs" style={{ color: 'var(--color-text-primary)' }}>{row.cliente}</strong>
                      <span className="status-badge" style={statusStyle(status, t)}>{status}</span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
                      <span>{formatHistoryDate(row.data, locale)}</span>
                      <span>{t('hist.planned')} {row.horario_planejado?.slice(0, 5) || '—'}</span>
                      <span>{t('hist.actual')} {row.horario_real?.slice(0, 5) || '—'}</span>
                    </div>
                    {isSimulatedExpedition(row) && (
                      <span className="text-[10px] font-bold text-amber-400">{t('hist.simulated')}</span>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="hidden md:block overflow-auto" style={{ maxHeight: '420px' }}>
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
                  {expeditionHistory.map(row => {
                    const status = getHistoryStatus(row, t)
                    return (
                      <tr key={row.id}>
                        <td className="font-mono">{formatHistoryDate(row.data, locale)}</td>
                        <td className="font-medium">
                          <div>{row.cliente}</div>
                          {isSimulatedExpedition(row) && (
                            <span className="text-[10px] font-bold text-amber-400">{t('hist.simulated')}</span>
                          )}
                        </td>
                        <td className="font-mono">{row.horario_planejado?.slice(0, 5) || '—'}</td>
                        <td className="font-mono">{row.horario_real?.slice(0, 5) || '—'}</td>
                        <td><span className="status-badge" style={statusStyle(status, t)}>{status}</span></td>
                        <td className="font-mono">{Number(row.peso_previsto_kg || 0).toLocaleString(locale)}</td>
                        <td className="font-mono">{Number(row.peso_expedido_kg || 0).toLocaleString(locale)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Ranking */}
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

function getHistoryStatus(row: MonthlyExpedition, t: (key: TKey) => string): string {
  if (row.status === 'concluido') {
    if (!row.horario_real) return t('status.concluded')
    return row.horario_real.slice(0, 5) <= row.horario_planejado.slice(0, 5)
      ? t('status.withinTime')
      : t('status.overdue')
  }
  if (row.status === 'atrasado') return t('status.overdue')
  if (row.status === 'proximo') return t('status.nearLimit')
  return t('status.pending')
}

function isSimulatedExpedition(row: MonthlyExpedition): boolean {
  return row.origem?.toLowerCase() === 'mock' || row.observacoes?.toUpperCase().includes('[MOCK') === true
}

function statusStyle(status: string, t: (key: TKey) => string): CSSProperties {
  const color = status === t('status.withinTime')
    ? 'var(--color-status-ok)'
    : status === t('status.overdue')
    ? 'var(--color-status-danger)'
    : status === t('status.nearLimit')
    ? 'var(--color-status-warning)'
    : 'var(--color-status-info)'
  return { color, background: 'var(--color-surface-2)' }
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
