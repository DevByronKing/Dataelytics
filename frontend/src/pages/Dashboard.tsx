import React, { useState, useEffect } from 'react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import { useExpedicao, useProducao } from '../hooks/useData'
import { apiFetch } from '../lib/supabase'
import { HelpIcon } from '../components/HelpIcon'
import DatePicker from '../components/DatePicker'
import KPIDetailModal, { type ModalVariant } from '../components/KPIDetailModal'
import { useLanguage } from '../i18n/LanguageContext'
import { exportToPDF } from '../lib/exportUtils'
import { Icons } from '../components/Icons'

interface HistPoint {
  name: string
  eficiencia: number
}

export default function Dashboard() {
  const { t, locale } = useLanguage()
  const [selectedDate, setSelectedDate] = useState<string>('')
  const { expedicoes, stats } = useExpedicao(selectedDate)
  const { resumo, porCliente } = useProducao(selectedDate)
  const [insights, setInsights] = useState<string>('')
  const [trend, setTrend] = useState<HistPoint[]>([])
  const [activeModal, setActiveModal] = useState<ModalVariant | null>(null)

  useEffect(() => {
    const d = selectedDate ? `?date=${selectedDate}` : ''
    apiFetch<{ data: { insights: string } }>(`/ai/insights${d}`)
      .then(r => setInsights(r.data.insights))
      .catch(() => {})
  }, [selectedDate])

  useEffect(() => {
    apiFetch<{ data: { diario: { data: string; eficiencia: number }[] } }>('/producao/historico')
      .then(r => {
        const last7 = (r.data.diario || []).slice(-7).map(item => ({
          name: `${item.data.slice(8, 10)}/${item.data.slice(5, 7)}`,
          eficiencia: Number(Number(item.eficiencia).toFixed(1)),
        }))
        if (last7.length > 0) setTrend(last7)
      })
      .catch(() => {})
  }, [])

  const debitoD1 = 1250
  const penaltiEficiencia = 5.2
  const eficienciaReal = Math.max(0, resumo.eficiencia - penaltiEficiencia)
  const efColor = eficienciaReal >= 94 ? 'var(--color-status-ok)' : 'var(--color-status-danger)'
  const andamentoPct = stats.total > 0 ? ((stats.concluidos / stats.total) * 100).toFixed(1) : '0.0'

  const chartData = trend.length > 0
    ? trend
    : [
        { name: 'D-6', eficiencia: 91.4 },
        { name: 'D-5', eficiencia: 93.8 },
        { name: 'D-4', eficiencia: 90.5 },
        { name: 'D-3', eficiencia: 95.1 },
        { name: 'D-2', eficiencia: 96.2 },
        { name: 'D-1', eficiencia: 92.9 },
        { name: 'Hoje', eficiencia: Number(resumo.eficiencia.toFixed(1)) || 94.0 },
      ]

  const notifyManagement = async () => {
    const text =
      `🚨 *ALERTA OPERACIONAL — DÉBITO D-1*\n` +
      `Carga herdada: ${debitoD1.toLocaleString('pt-BR')} pçs · Impacto: -${penaltiEficiencia.toFixed(1)}%\n` +
      `Eficiência real projetada: ${eficienciaReal.toFixed(1)}% (Meta ≥ 94%)`
    try {
      const res = await fetch('http://localhost:3005/api/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ number: '91981646532', message: text }),
      })
      if (res.ok) alert('Alerta enviado via backend!')
      else window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank')
    } catch {
      window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank')
    }
  }

  return (
    <div className="space-y-5 relative" style={{ animation: 'var(--animate-in)' }} id="dashboard-view">
      {/* Compact Header Toolbar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <h2 className="text-lg sm:text-xl font-bold tracking-tight" style={{ color: 'var(--color-text-primary)' }}>
          {t('dash.overview')}
        </h2>
        <div className="flex flex-wrap gap-2 items-center">
          <DatePicker value={selectedDate} onChange={setSelectedDate} placeholder={t('common.today')} />
          <button
            type="button"
            onClick={() => exportToPDF('dashboard-view', `dashboard-datalytics-${selectedDate || 'hoje'}.pdf`)}
            className="btn-export"
          >
            <Icons.Download className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Compact Data-Driven D-1 Strip (no wall of text) */}
      {debitoD1 > 0 && (
        <div
          className="rounded-xl px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
          style={{ background: 'rgba(239,68,68,0.07)', border: '1px solid rgba(239,68,68,0.22)' }}
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-red-500/15" style={{ color: 'var(--color-status-danger)' }}>
              <Icons.Alert className="w-3.5 h-3.5" />
              Débito D-1
              <HelpIcon text="Peças recebidas no dia anterior ainda não processadas, consumindo capacidade das máquinas no turno atual." />
            </span>
            <span style={{ color: 'var(--color-text-secondary)' }}>
              Passivo: <strong className="font-mono" style={{ color: 'var(--color-text-primary)' }}>{debitoD1.toLocaleString(locale)} pçs</strong>
            </span>
            <span className="hidden sm:inline opacity-30">•</span>
            <span style={{ color: 'var(--color-text-secondary)' }}>
              Capacidade: <strong className="font-mono" style={{ color: 'var(--color-status-danger)' }}>-{penaltiEficiencia.toFixed(1)} p.p.</strong>
            </span>
            <span className="hidden sm:inline opacity-30">•</span>
            <span style={{ color: 'var(--color-text-secondary)' }}>
              Custo extra est.: <strong className="font-mono" style={{ color: 'var(--color-status-danger)' }}>R$ 4.250/mês</strong>
            </span>
          </div>

          <button
            type="button"
            onClick={notifyManagement}
            className="self-start md:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white transition-transform hover:scale-[1.02] shrink-0"
            style={{ background: '#16A34A' }}
          >
            <span>{t('dash.notifyMgmt')}</span>
            <Icons.ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 5 Clean Vector KPI Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <KPICard
          label={t('dash.kpiProgress')}
          value={`${andamentoPct}%`}
          sub={`${stats.concluidos}/${stats.total}`}
          Icon={Icons.Activity}
          variant={parseFloat(andamentoPct) === 100 ? 'success' : undefined}
          onClick={() => setActiveModal('andamento')}
        />
        <KPICard
          label={t('dash.kpiPlanned')}
          value={stats.total}
          sub={`${(stats.peso_previsto_total / 1000).toFixed(1)}t`}
          Icon={Icons.Clipboard}
          onClick={() => setActiveModal('total')}
        />
        <KPICard
          label={t('dash.kpiShipped')}
          value={stats.concluidos}
          sub={`${(stats.peso_expedido_total / 1000).toFixed(1)}t`}
          Icon={Icons.Check}
          variant="success"
          onClick={() => setActiveModal('expedidos')}
        />
        <KPICard
          label={t('dash.kpiDelayed')}
          value={stats.atrasados}
          sub={stats.proximos > 0 ? `+${stats.proximos} próx.` : 'SLA'}
          Icon={Icons.Clock}
          variant={stats.atrasados > 0 ? 'danger' : 'success'}
          onClick={() => setActiveModal('atrasados')}
        />
        <KPICard
          label={t('dash.kpiRealEff')}
          value={`${eficienciaReal.toFixed(1)}%`}
          sub={`${t('common.target')} ≥ 94%`}
          Icon={Icons.Factory}
          variant={eficienciaReal >= 94 ? 'success' : 'danger'}
          onClick={() => setActiveModal('eficiencia')}
        />
      </div>

      {/* Row 2: Real 7-Day Efficiency Chart + Monthly Hidden Cost */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 card-glass p-5">
          <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--color-text-secondary)' }}>
              <Icons.Trend className="w-4 h-4 text-[#1E6FB8]" />
              {t('dash.trendTitle')}
            </h3>
            <span className="text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-full" style={{ background: 'rgba(24,195,218,0.12)', color: 'var(--brand-blue)' }}>
              {t('common.target')} 94%
            </span>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorEff" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#18C3DA" stopOpacity={0.5} />
                    <stop offset="95%" stopColor="#1E6FB8" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="name" stroke="var(--color-text-muted)" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis width={46} stroke="var(--color-text-muted)" fontSize={11} tickLine={false} axisLine={false} domain={[50, (max: number) => Math.max(100, Math.ceil(max))]} tickFormatter={(v: number) => `${Math.round(v)}%`} />
                <Tooltip
                  formatter={(v: any) => [`${v}%`, t('prod.efficiency')]}
                  contentStyle={{
                    background: 'var(--color-surface-1)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '10px',
                    color: 'var(--color-text-primary)',
                    boxShadow: 'var(--glass-shadow)',
                    fontSize: '12px',
                  }}
                />
                <ReferenceLine y={94} stroke="#EF4444" strokeDasharray="4 4" strokeOpacity={0.7} />
                <Area type="monotone" dataKey="eficiencia" stroke="#1E6FB8" fillOpacity={1} fill="url(#colorEff)" strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Hidden Cost Card */}
        <div className="card-glass p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5" style={{ color: 'var(--color-text-secondary)' }}>
              <Icons.Dollar className="w-4 h-4 text-red-500" />
              {t('dash.hiddenCost')}
              <HelpIcon text="Gasto logístico extra gerado por rotas avulsas emergenciais e horas extras de motoristas." />
            </h3>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>{t('dash.hiddenCostSub')}</p>
          </div>

          <div className="my-4 rounded-xl p-4 text-center" style={{ background: 'rgba(239,68,68,0.07)', border: '1px solid rgba(239,68,68,0.18)' }}>
            <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-muted)' }}>{t('dash.estimatedTotal')}</span>
            <div className="text-2xl sm:text-3xl font-mono font-extrabold mt-0.5" style={{ color: 'var(--color-status-danger)' }}>R$ 4.250</div>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between items-center py-1.5 px-2.5 rounded-lg" style={{ background: 'var(--color-surface-2)' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>{t('dash.extraFuel')}</span>
              <span className="font-mono font-bold" style={{ color: 'var(--color-text-primary)' }}>R$ 2.800</span>
            </div>
            <div className="flex justify-between items-center py-1.5 px-2.5 rounded-lg" style={{ background: 'var(--color-surface-2)' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>{t('dash.overtime')}</span>
              <span className="font-mono font-bold" style={{ color: 'var(--color-text-primary)' }}>R$ 1.450</span>
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Plant Efficiency Gauge + Expedition Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 card-glass p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--color-text-secondary)' }}>
              <Icons.Factory className="w-4 h-4 text-[#1E6FB8]" />
              {t('dash.plantEff')}
            </h3>
            <span className="text-xs font-mono font-bold" style={{ color: efColor }}>
              {eficienciaReal.toFixed(1)}% / 94%
            </span>
          </div>

          <div className="space-y-3.5">
            <div>
              <div className="flex justify-between text-xs mb-1 font-medium" style={{ color: 'var(--color-text-secondary)' }}>
                <span>{t('dash.grossEff')}</span>
                <span className="font-mono font-semibold">{resumo.eficiencia.toFixed(1)}%</span>
              </div>
              <div className="progress-track" style={{ background: 'var(--color-surface-3)', height: '14px' }}>
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{ width: `${Math.min(100, resumo.eficiencia)}%`, background: 'var(--brand-blue)' }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1 font-medium">
                <span style={{ color: 'var(--color-text-primary)' }}>
                  {t('dash.kpiRealEff')} <span className="font-mono font-bold ml-1" style={{ color: 'var(--color-status-danger)' }}>(-{penaltiEficiencia.toFixed(1)}%)</span>
                </span>
                <span className="font-mono font-bold" style={{ color: efColor }}>{eficienciaReal.toFixed(1)}%</span>
              </div>
              <div className="progress-track relative" style={{ background: 'var(--color-surface-3)', height: '20px' }}>
                <div
                  className={`progress-fill ${eficienciaReal >= 94 ? 'meta-ok' : ''}`}
                  style={{ width: `${Math.min(100, eficienciaReal)}%`, background: efColor, height: '100%', fontSize: '11px' }}
                >
                  {eficienciaReal.toFixed(1)}%
                </div>
                <div className="absolute top-0 bottom-0" style={{ left: '94%', zIndex: 10 }} title="Meta: 94%">
                  <div className="h-[130%] w-[2.5px] -top-[15%] relative bg-amber-400 rounded-full" />
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 mt-4">
            <MiniStat label={t('dash.inflow')} value={`${(resumo.entrada_total / 1000).toFixed(1)}t`} color="var(--color-status-info)" />
            <MiniStat label={t('dash.outflow')} value={`${(resumo.saida_total / 1000).toFixed(1)}t`} color="var(--brand-blue)" />
            <MiniStat label={t('dash.pending')} value={`${(resumo.pendente / 1000).toFixed(1)}t`} color="var(--color-status-warning)" />
          </div>
        </div>

        {/* Expedition Distribution with proportional micro-bars */}
        <div className="card-glass p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--color-text-secondary)' }}>
              <Icons.Truck className="w-4 h-4 text-[#1E6FB8]" />
              {t('dash.shipToday')}
            </h3>
            <span className="text-xs font-mono font-bold" style={{ color: 'var(--color-text-primary)' }}>
              {stats.total} rotas
            </span>
          </div>

          <div className="space-y-3 my-auto">
            <StatBar label={t('dash.completed')} value={stats.concluidos} total={stats.total} color="var(--brand-cyan)" />
            <StatBar label={t('dash.onTime')} value={stats.no_prazo} total={stats.total} color="var(--color-status-ok)" />
            <StatBar label={t('dash.nearLimit')} value={stats.proximos} total={stats.total} color="var(--color-status-warning)" />
            <StatBar label={t('dash.kpiDelayed')} value={stats.atrasados} total={stats.total} color="var(--color-status-danger)" />
          </div>
        </div>
      </div>

      {/* Compact AI Insights */}
      {insights && (
        <div className="ai-panel p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--brand-blue)' }}>
              <Icons.Sparkles className="w-4 h-4" />
              {t('dash.aiInsights')}
            </h3>
            <span className="text-[10px] px-2 py-0.5 rounded-full font-bold" style={{ background: 'rgba(24,195,218,0.14)', color: 'var(--brand-blue)' }}>
              {t('dash.auto')}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {insights
              .split('\n\n')
              .map(p => p.trim())
              .filter(Boolean)
              .slice(0, 4)
              .map((pText, i) => {
                let borderColor = 'var(--brand-blue)'
                if (pText.includes('⚠️') || pText.includes('🔴') || pText.toLowerCase().includes('atraso')) borderColor = 'var(--color-status-danger)'
                else if (pText.includes('⏰') || pText.toLowerCase().includes('limite')) borderColor = 'var(--color-status-warning)'
                return (
                  <div
                    key={i}
                    className="p-3 rounded-xl text-xs leading-relaxed"
                    style={{
                      background: 'var(--color-surface-1)',
                      border: '1px solid var(--border-subtle)',
                      borderLeft: `3px solid ${borderColor}`,
                      color: 'var(--color-text-secondary)',
                    }}
                  >
                    {pText.split('**').map((part, j) =>
                      j % 2 === 1 ? (
                        <strong key={j} style={{ color: 'var(--color-text-primary)' }}>{part}</strong>
                      ) : (
                        <span key={j}>{part}</span>
                      )
                    )}
                  </div>
                )
              })}
          </div>
        </div>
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
  Icon,
  variant,
  onClick,
}: {
  label: string
  value: string | number
  sub: string
  Icon: React.FC<{ className?: string }>
  variant?: string
  onClick?: () => void
}) {
  return (
    <div
      className={`kpi-card !p-4 ${variant || ''}`}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={e => e.key === 'Enter' && onClick?.()}
    >
      <div className="flex items-center justify-between mb-2.5">
        <span className="kpi-icon-box"><Icon className="w-4 h-4" /></span>
        <Icons.ArrowUpRight className="w-3.5 h-3.5 kpi-arrow" />
      </div>
      <p className="font-mono text-2xl font-extrabold leading-none" style={{ color: 'var(--color-text-primary)' }}>
        {value}
      </p>
      <div className="flex items-center justify-between gap-2 mt-2">
        <span className="text-[11px] font-semibold truncate" style={{ color: 'var(--color-text-secondary)' }}>{label}</span>
        <span className="text-[10px] font-mono shrink-0" style={{ color: 'var(--color-text-muted)' }}>{sub}</span>
      </div>
    </div>
  )
}

function MiniStat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="text-center py-2.5 px-2 rounded-xl" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}>
      <p className="font-mono text-base sm:text-lg font-extrabold" style={{ color }}>{value}</p>
      <p className="text-[10px] font-semibold uppercase tracking-wider mt-0.5" style={{ color: 'var(--color-text-muted)' }}>{label}</p>
    </div>
  )
}

function StatBar({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0
  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1">
        <span className="font-medium" style={{ color: 'var(--color-text-secondary)' }}>{label}</span>
        <span className="font-mono font-bold" style={{ color: 'var(--color-text-primary)' }}>
          {value} <span className="text-[10px] font-normal" style={{ color: 'var(--color-text-muted)' }}>({pct}%)</span>
        </span>
      </div>
      <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--color-surface-3)' }}>
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  )
}
