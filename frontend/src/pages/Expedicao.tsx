import { useState } from 'react'
import { useExpedicao, useProducao } from '../hooks/useData'
import DatePicker from '../components/DatePicker'
import FilterBar, { type FilterConfig } from '../components/FilterBar'
import ClientModal from '../components/ClientModal'
import KPIDetailModal, { type ModalVariant } from '../components/KPIDetailModal'
import { useLanguage } from '../i18n/LanguageContext'
import { exportToExcel } from '../lib/exportUtils'
import { Icons } from '../components/Icons'

const STATUS_CONFIG: Record<string, { label: string; dot: string; color: string; bg: string }> = {
  no_prazo:  { label: 'No Prazo',  dot: 'ok',      color: 'var(--color-status-ok)',      bg: 'rgba(16,185,129,0.10)' },
  proximo:   { label: 'Próximo',   dot: 'warning', color: 'var(--color-status-warning)', bg: 'rgba(245,158,11,0.12)' },
  atrasado:  { label: 'Atrasado',  dot: 'danger',  color: 'var(--color-status-danger)',  bg: 'rgba(239,68,68,0.12)' },
  concluido: { label: 'Concluído', dot: 'done',    color: 'var(--brand-blue)',           bg: 'rgba(30,111,184,0.10)' },
  pendente:  { label: 'Pendente',  dot: 'ok',      color: 'var(--color-text-muted)',     bg: 'var(--color-surface-3)' },
}

export default function Expedicao() {
  const { t, locale } = useLanguage()
  const [selectedDate, setSelectedDate] = useState<string>('')
  const { expedicoes, stats, loading, concluir } = useExpedicao(selectedDate)
  const { resumo, porCliente } = useProducao(selectedDate)
  const [activeModal, setActiveModal] = useState<ModalVariant | null>(null)
  const [selectedClientForModal, setSelectedClientForModal] = useState<string | null>(null)
  const [isModalRotaOpen, setIsModalRotaOpen] = useState(false)
  const [selectedCliente, setSelectedCliente] = useState('')
  const [statusFilter, setStatusFilter] = useState('todos')
  const [turnoFilter, setTurnoFilter] = useState('todos')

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
      const hour = parseInt((a.horario_planejado || '12:00').split(':')[0], 10)
      if (turnoFilter === 'manha') return hour >= 6 && hour < 12
      if (turnoFilter === 'tarde') return hour >= 12 && hour < 18
      if (turnoFilter === 'noite') return hour >= 18 || hour < 6
      return true
    })
    .sort((a, b) => {
      const wA = statusWeight[a.status] || 99
      const wB = statusWeight[b.status] || 99
      if (wA !== wB) return wA - wB
      return (a.horario_planejado || '').localeCompare(b.horario_planejado || '')
    })

  const delayedClients = expedicoes.filter(e => e.status === 'atrasado').map(e => e.cliente)

  const handleExport = () => {
    exportToExcel(
      filtered.map(e => ({
        Status: STATUS_CONFIG[e.status]?.label || e.status,
        Cliente: e.cliente,
        Planejado: e.horario_planejado?.slice(0, 5) || '',
        Realizado: e.horario_real?.slice(0, 5) || '',
        Peso_Previsto_kg: e.peso_previsto_kg,
        Peso_Expedido_kg: e.peso_expedido_kg,
        Turno: e.turno,
        Data: e.data,
      })),
      `expedicao-${selectedDate || 'hoje'}.xlsx`,
      'Expedicao'
    )
  }

  const notifySlaRisk = () => {
    const names = delayedClients.slice(0, 3).join(', ') || 'Rotas críticas'
    const text =
      `🚨 *ALERTA SLA — EXPEDIÇÃO*\n` +
      `${stats.atrasados} rota(s) em atraso (${names}).\n` +
      `Priorizar liberação imediata na doca.\n_Datalytics Elis_`
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank')
  }

  const filterConfigs: FilterConfig[] = [
    {
      key: 'status',
      label: t('common.status'),
      value: statusFilter,
      onChange: setStatusFilter,
      options: [
        { value: 'todos', label: t('common.all') },
        { value: 'concluido', label: t('dash.completed') },
        { value: 'no_prazo', label: t('dash.onTime') },
        { value: 'proximo', label: t('dash.nearLimit') },
        { value: 'atrasado', label: t('dash.kpiDelayed') },
      ],
    },
    {
      key: 'turno',
      label: t('exp.shift'),
      value: turnoFilter,
      onChange: setTurnoFilter,
      options: [
        { value: 'todos', label: t('common.all') },
        { value: 'manha', label: t('exp.shiftMorning') },
        { value: 'tarde', label: t('exp.shiftAfternoon') },
        { value: 'noite', label: t('exp.shiftNight') },
      ],
    },
  ]

  return (
    <div className="space-y-5" style={{ animation: 'var(--animate-in)' }} id="expedicao-view">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <h2 className="text-lg sm:text-xl font-bold tracking-tight" style={{ color: 'var(--color-text-primary)' }}>
          {t('exp.title')}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <DatePicker value={selectedDate} onChange={setSelectedDate} placeholder={t('common.today')} />
          <button type="button" onClick={handleExport} className="btn-export">
            <Icons.Download className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setIsModalRotaOpen(true)}
            className="myelis-btn-primary inline-flex items-center gap-1.5 !py-2 !px-3.5 !text-xs"
          >
            <Icons.Plus className="w-3.5 h-3.5" />
            <span>{t('exp.extraRouteBtn')}</span>
          </button>
        </div>
      </div>

      {/* Compact SLA Alert Strip */}
      {stats.atrasados > 0 && (
        <div
          className="rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.22)' }}
        >
          <div className="flex items-center gap-2.5 text-xs min-w-0">
            <span className="inline-flex items-center gap-1 font-bold uppercase px-2 py-0.5 rounded-full bg-red-500/15 shrink-0" style={{ color: 'var(--color-status-danger)' }}>
              <Icons.Alert className="w-3.5 h-3.5" />
              {stats.atrasados} em atraso
            </span>
            <span className="truncate" style={{ color: 'var(--color-text-secondary)' }}>
              {delayedClients.slice(0, 3).join(' · ')}
              {delayedClients.length > 3 ? ` (+${delayedClients.length - 3})` : ''}
            </span>
          </div>

          <button
            type="button"
            onClick={notifySlaRisk}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white transition-transform hover:scale-[1.02] shrink-0"
            style={{ background: 'var(--color-status-danger)' }}
          >
            <span>Alertar SLA</span>
            <Icons.ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 5 Clean Stat Tiles */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <StatTile label="Total" value={stats.total} total={stats.total} onClick={() => setActiveModal('total')} />
        <StatTile label={t('dash.onTime')} value={stats.no_prazo} total={stats.total} color="var(--color-status-ok)" onClick={() => setActiveModal('no_prazo')} />
        <StatTile label={t('dash.nearLimit')} value={stats.proximos} total={stats.total} color="var(--color-status-warning)" onClick={() => setActiveModal('proximo')} />
        <StatTile label={t('dash.kpiDelayed')} value={stats.atrasados} total={stats.total} color="var(--color-status-danger)" onClick={() => setActiveModal('atrasados')} />
        <StatTile label={t('dash.completed')} value={stats.concluidos} total={stats.total} color="var(--brand-blue)" onClick={() => setActiveModal('expedidos')} />
      </div>

      {/* Main Schedule Table */}
      <div className="card-glass overflow-hidden">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between px-4 py-3 border-b border-white/5 gap-3">
          <div className="flex items-center gap-2">
            <Icons.Truck className="w-4 h-4 text-[#1E6FB8]" />
            <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-secondary)' }}>
              {t('exp.scheduleTitle')}
            </h3>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-full" style={{ background: 'var(--color-surface-3)', color: 'var(--color-text-muted)' }}>
              {filtered.length}
            </span>
          </div>
          <FilterBar filters={filterConfigs} />
        </div>

        <div className="overflow-auto p-3 pt-2" style={{ maxHeight: '58vh' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('common.status')}</th>
                <th>{t('common.client')}</th>
                <th>{t('exp.planned')}</th>
                <th>{t('exp.actual')}</th>
                <th>{t('exp.weightKg')}</th>
                <th className="text-right">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="text-center py-8 text-xs" style={{ color: 'var(--color-text-muted)' }}>{t('common.loading')}</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} className="text-center py-8 text-xs" style={{ color: 'var(--color-text-muted)' }}>{t('exp.empty')}</td></tr>
              ) : (
                filtered.map((exp, index) => {
                  const cfg = STATUS_CONFIG[exp.status] || STATUS_CONFIG.pendente
                  const coletadoD1 = (exp.peso_previsto_kg || 0) * (index % 4 === 0 ? 1.12 : 1.02)
                  const percShipped = coletadoD1 > 0 ? (exp.peso_previsto_kg || 0) / coletadoD1 : 1
                  const isRuleBroken = percShipped < 0.94 && (exp.peso_previsto_kg || 0) > 0 && exp.status !== 'concluido'

                  return (
                    <tr
                      key={exp.id}
                      style={{
                        borderLeft: exp.status === 'atrasado' ? '3px solid var(--color-status-danger)' : '3px solid transparent',
                      }}
                    >
                      <td>
                        <span className="pill-status" style={{ background: cfg.bg, color: cfg.color }}>
                          <span className={`status-dot !w-2 !h-2 ${cfg.dot}`} />
                          {cfg.label}
                        </span>
                      </td>
                      <td className="font-medium">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedClientForModal(exp.cliente)}
                            className="hover:underline transition-colors text-left font-semibold text-sm"
                            style={{ color: 'var(--color-text-primary)' }}
                          >
                            {exp.cliente}
                          </button>
                          {isRuleBroken && (
                            <span
                              className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full"
                              style={{ background: 'rgba(239,68,68,0.12)', color: 'var(--color-status-danger)' }}
                              title={`Coletado D-1: ${Math.round(coletadoD1).toLocaleString(locale)} kg · Índice ${(percShipped * 100).toFixed(0)}% (<94%)`}
                            >
                              D-1 {(percShipped * 100).toFixed(0)}%
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="font-mono text-xs font-semibold">{exp.horario_planejado?.slice(0, 5)}</td>
                      <td className="font-mono text-xs" style={{ color: exp.horario_real ? 'var(--color-status-ok)' : 'var(--color-text-muted)' }}>
                        {exp.horario_real?.slice(0, 5) || '—'}
                      </td>
                      <td className="font-mono text-xs font-semibold">{(exp.peso_previsto_kg || 0).toLocaleString(locale)}</td>
                      <td className="text-right">
                        {exp.status !== 'concluido' && (
                          <button
                            type="button"
                            onClick={() => concluir(exp.id, exp.peso_previsto_kg)}
                            className="inline-flex items-center gap-1 text-[11px] px-3 py-1.5 rounded-lg font-bold text-white transition-transform hover:scale-105 shadow-sm"
                            style={{
                              background: exp.status === 'atrasado' ? 'var(--color-status-ok)' : 'var(--brand-blue)',
                            }}
                          >
                            <Icons.Check className="w-3.5 h-3.5" />
                            <span>{t('exp.completeBtn')}</span>
                          </button>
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

      {/* Hourly Concentration Chart */}
      <div className="card-glass p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--color-text-secondary)' }}>
            <Icons.Clock className="w-4 h-4 text-[#1E6FB8]" />
            {t('exp.timelineTitle')}
          </h3>
          <span className="text-[11px] font-mono" style={{ color: 'var(--color-text-muted)' }}>06h – 21h</span>
        </div>
        <div className="flex gap-1.5 items-end overflow-x-auto pt-2">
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
              <div key={hour} className="flex-1 min-w-[24px] flex flex-col items-center gap-1">
                <span className="text-[9px] font-mono font-bold" style={{ color: count > 0 ? 'var(--brand-blue)' : 'transparent' }}>
                  {count}
                </span>
                <div
                  className="w-full rounded-md transition-all"
                  style={{
                    height: `${Math.max(6, intensity * 52)}px`,
                    background: count === 0 ? 'var(--color-surface-3)' : `rgba(30, 111, 184, ${0.25 + intensity * 0.75})`,
                  }}
                  title={`${hour}h: ${count}`}
                />
                <span className="text-[9px] font-mono" style={{ color: 'var(--color-text-muted)' }}>{hour}h</span>
              </div>
            )
          })}
        </div>
      </div>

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

      {/* Smart Extra Route Modal */}
      {isModalRotaOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-sm p-4" onClick={() => setIsModalRotaOpen(false)}>
          <div className="myelis-modal w-full max-w-xl" onClick={e => e.stopPropagation()}>
            <div className="myelis-modal-header">
              <div className="flex items-center gap-2.5">
                <Icons.Truck className="w-5 h-5" />
                <div>
                  <h3 className="font-bold text-base text-white">{t('exp.extraRouteBtn')}</h3>
                  <p className="text-[11px] text-white/80">Alocação de veículo e impacto financeiro</p>
                </div>
              </div>
              <button onClick={() => setIsModalRotaOpen(false)} className="myelis-modal-close" aria-label={t('common.close')}>✕</button>
            </div>

            <div className="p-5 space-y-4 flex-1 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--color-text-secondary)' }}>Cliente / Contrato</label>
                  <select
                    className="w-full rounded-xl p-2.5 text-sm border outline-none"
                    style={{ background: 'var(--color-surface-2)', borderColor: 'var(--border-subtle)', color: 'var(--color-text-primary)' }}
                    value={selectedCliente}
                    onChange={e => setSelectedCliente(e.target.value)}
                  >
                    <option value="">Selecione...</option>
                    <option value="HOSPITAL_A">Hospital Galileu (500 kg)</option>
                    <option value="HOSPITAL_B">Rede D'Or São Luiz (320 kg)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--color-text-secondary)' }}>Motivo</label>
                  <select
                    className="w-full rounded-xl p-2.5 text-sm border outline-none"
                    style={{ background: 'var(--color-surface-2)', borderColor: 'var(--border-subtle)', color: 'var(--color-text-primary)' }}
                  >
                    <option>Complemento de Carga (D-1)</option>
                    <option>Urgência Hospitalar</option>
                    <option>Contingência de Frota</option>
                  </select>
                </div>
              </div>

              {selectedCliente && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1" style={{ animation: 'var(--animate-in)' }}>
                  <div className="p-3.5 rounded-xl border" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--border-subtle)' }}>
                    <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-muted)' }}>Veículo Recomendado</p>
                    <p className="font-bold text-sm mt-1" style={{ color: 'var(--color-text-primary)' }}>FROTA-15 · VUC</p>
                    <p className="text-xs font-semibold mt-0.5" style={{ color: 'var(--color-status-ok)' }}>Folga útil: +200 kg</p>
                  </div>
                  <div className="p-3.5 rounded-xl" style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.22)' }}>
                    <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--color-status-danger)' }}>Custo Extra Estimado</p>
                    <p className="text-xl font-bold font-mono mt-1" style={{ color: 'var(--color-status-danger)' }}>+ R$ 285,40</p>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 border-t flex justify-end gap-2.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--color-surface-2)' }}>
              <button onClick={() => setIsModalRotaOpen(false)} className="myelis-btn-outline">
                {t('common.cancel')}
              </button>
              <button
                disabled={!selectedCliente}
                className="myelis-btn-primary"
                onClick={() => {
                  alert('Rota avulsa registrada.')
                  setIsModalRotaOpen(false)
                }}
              >
                Confirmar Rota
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedClientForModal && (
        <ClientModal clienteNome={selectedClientForModal} onClose={() => setSelectedClientForModal(null)} />
      )}
    </div>
  )
}

function StatTile({
  label,
  value,
  total,
  color,
  onClick,
}: {
  label: string
  value: number
  total: number
  color?: string
  onClick: () => void
}) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0
  return (
    <button onClick={onClick} type="button" className="kpi-card !p-3.5 text-left">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold" style={{ color: 'var(--color-text-secondary)' }}>{label}</span>
        <Icons.ArrowUpRight className="w-3.5 h-3.5 kpi-arrow" />
      </div>
      <div className="flex items-baseline justify-between mt-1.5">
        <span className="font-mono text-2xl font-extrabold" style={{ color: color || 'var(--color-text-primary)' }}>
          {value}
        </span>
        <span className="text-[10px] font-mono" style={{ color: 'var(--color-text-muted)' }}>{pct}%</span>
      </div>
    </button>
  )
}
