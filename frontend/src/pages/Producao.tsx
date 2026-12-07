import React, { useState } from 'react'
import { useProducao, useExpedicao } from '../hooks/useData'
import DatePicker from '../components/DatePicker'
import FilterBar, { type FilterConfig } from '../components/FilterBar'
import KPIDetailModal, { type ModalVariant } from '../components/KPIDetailModal'
import { useLanguage } from '../i18n/LanguageContext'
import { exportToExcel } from '../lib/exportUtils'
import { Icons } from '../components/Icons'

export default function Producao() {
  const { t, locale } = useLanguage()
  const [selectedDate, setSelectedDate] = useState<string>('')
  const { resumo, porCliente, loading } = useProducao(selectedDate)
  const { expedicoes, stats } = useExpedicao(selectedDate)
  const [activeModal, setActiveModal] = useState<ModalVariant | null>(null)
  const [metaFilter, setMetaFilter] = useState('todos')

  const filterConfigs: FilterConfig[] = [
    {
      key: 'meta',
      label: t('prod.efficiency'),
      value: metaFilter,
      onChange: setMetaFilter,
      options: [
        { value: 'todos', label: t('common.all') },
        { value: 'ok', label: `${t('common.target')} ≥ 94%` },
        { value: 'abaixo', label: '< 94%' },
      ],
    },
  ]

  const filteredClientes = [...porCliente].filter(c => {
    if (metaFilter === 'ok') return c.eficiencia >= 94
    if (metaFilter === 'abaixo') return c.eficiencia < 94
    return true
  })

  const efColor = resumo.eficiencia >= 94 ? 'var(--color-status-ok)' : 'var(--color-status-danger)'
  const hitCount = porCliente.filter(c => c.eficiencia >= 94).length

  const handleExport = () => {
    exportToExcel(
      filteredClientes.map(c => ({
        Cliente: c.cliente,
        Previsto_kg: c.peso_previsto,
        Expedido_kg: c.peso_expedido,
        Eficiencia_pct: c.eficiencia,
        Status: c.status,
      })),
      `producao-${selectedDate || 'hoje'}.xlsx`,
      'Producao'
    )
  }

  return (
    <div className="space-y-5" style={{ animation: 'var(--animate-in)' }} id="producao-view">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <h2 className="text-lg sm:text-xl font-bold tracking-tight" style={{ color: 'var(--color-text-primary)' }}>
          {t('prod.title')}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <DatePicker value={selectedDate} onChange={setSelectedDate} placeholder={t('common.today')} />
          <button type="button" onClick={handleExport} className="btn-export">
            <Icons.Download className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
        </div>
      </div>

      {/* 4 Crisp Data Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <ProdCard
          Icon={Icons.Box}
          label={t('prod.receivedWeight')}
          value={`${resumo.entrada_total.toLocaleString(locale)} kg`}
          sub={`${(resumo.entrada_total / 1000).toFixed(1)} t`}
          color="var(--color-status-info)"
          onClick={() => setActiveModal('total')}
        />
        <ProdCard
          Icon={Icons.Truck}
          label={t('prod.shippedWeight')}
          value={`${resumo.saida_total.toLocaleString(locale)} kg`}
          sub={`${(resumo.saida_total / 1000).toFixed(1)} t`}
          color="var(--brand-blue)"
          onClick={() => setActiveModal('expedidos')}
        />
        <ProdCard
          Icon={Icons.Clock}
          label={t('dash.pending')}
          value={`${resumo.pendente.toLocaleString(locale)} kg`}
          sub={`${(resumo.pendente / 1000).toFixed(1)} t`}
          color="var(--color-status-warning)"
        />
        <ProdCard
          Icon={Icons.Activity}
          label={t('dash.plantEff')}
          value={`${resumo.eficiencia.toFixed(1)}%`}
          sub={`${t('common.target')} ≥ 94%`}
          color={efColor}
          variant={resumo.eficiencia >= 94 ? 'success' : 'danger'}
          onClick={() => setActiveModal('eficiencia')}
        />
      </div>

      {/* Clean Plant Progress Gauge (removed redundant ASCII blocks) */}
      <div className="card-glass p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--color-text-secondary)' }}>
            <Icons.Factory className="w-4 h-4 text-[#1E6FB8]" />
            {t('prod.plantProgress')}
          </h3>
          <div className="flex items-center gap-2 text-xs font-mono">
            <span className="px-2.5 py-0.5 rounded-full font-semibold" style={{ background: 'var(--color-surface-3)', color: 'var(--color-text-secondary)' }}>
              {hitCount}/{porCliente.length} ≥ 94%
            </span>
            <span className="px-2.5 py-0.5 rounded-full font-bold" style={{ background: `${efColor}18`, color: efColor }}>
              {t('common.target')} 94%
            </span>
          </div>
        </div>

        <div className="progress-track relative" style={{ height: '28px' }}>
          <div
            className={`progress-fill ${resumo.eficiencia >= 94 ? 'meta-ok' : ''}`}
            style={{
              width: `${Math.min(100, resumo.eficiencia)}%`,
              fontSize: '0.8rem',
              height: '100%',
              borderRadius: '14px',
              background: resumo.eficiencia >= 94 ? undefined : 'var(--color-status-danger)',
            }}
          >
            {resumo.eficiencia.toFixed(1)}%
          </div>
          <div className="absolute top-0 bottom-0" style={{ left: '94%', zIndex: 10 }} title="Meta: 94%">
            <div className="h-[130%] w-[2.5px] -top-[15%] relative bg-amber-400 rounded-full" />
          </div>
        </div>

        <div className="flex justify-between mt-2 text-[10px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
          <span>0%</span>
          <span>25%</span>
          <span>50%</span>
          <span>75%</span>
          <span className="font-bold" style={{ color: 'var(--color-status-danger)' }}>94%</span>
          <span>100%</span>
        </div>
      </div>

      {/* Per-Client Efficiency Table */}
      <div className="card-glass overflow-hidden">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between px-4 py-3 border-b border-white/5 gap-3">
          <div className="flex items-center gap-2">
            <Icons.Clipboard className="w-4 h-4 text-[#1E6FB8]" />
            <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-secondary)' }}>
              {t('prod.byClient')}
            </h3>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-full" style={{ background: 'var(--color-surface-3)', color: 'var(--color-text-muted)' }}>
              {filteredClientes.length}
            </span>
          </div>
          <FilterBar filters={filterConfigs} />
        </div>

        <div className="overflow-auto p-3 pt-2" style={{ maxHeight: '54vh' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('common.status')}</th>
                <th>{t('common.client')}</th>
                <th>{t('exp.planned')} (kg)</th>
                <th>Exp. (kg)</th>
                <th>{t('prod.efficiency')}</th>
                <th>{t('prod.progress')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="text-center py-8 text-xs" style={{ color: 'var(--color-text-muted)' }}>{t('common.loading')}</td></tr>
              ) : filteredClientes.length === 0 ? (
                <tr><td colSpan={6} className="text-center py-8 text-xs" style={{ color: 'var(--color-text-muted)' }}>Sem registros para o filtro selecionado.</td></tr>
              ) : (
                filteredClientes.map((c, i) => {
                  const ef = parseFloat(String(c.eficiencia))
                  const efClr = ef >= 94 ? 'var(--color-status-ok)' : ef > 0 ? 'var(--color-status-danger)' : 'var(--color-text-muted)'
                  return (
                    <tr key={i}>
                      <td>
                        <span className={`status-dot ${c.status === 'concluido' ? 'done' : c.status === 'atrasado' ? 'danger' : c.status === 'proximo' ? 'warning' : 'ok'}`} />
                      </td>
                      <td className="font-semibold text-sm">{c.cliente}</td>
                      <td className="font-mono text-xs">{c.peso_previsto.toLocaleString(locale)}</td>
                      <td className="font-mono text-xs">{c.peso_expedido.toLocaleString(locale)}</td>
                      <td>
                        <span className="font-mono text-xs font-bold" style={{ color: efClr }}>{ef.toFixed(1)}%</span>
                      </td>
                      <td style={{ minWidth: '130px' }}>
                        <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: 'var(--color-surface-3)' }}>
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${Math.min(100, ef)}%`, background: ef >= 94 ? 'var(--color-status-ok)' : 'var(--brand-blue)' }}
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

function ProdCard({
  Icon,
  label,
  value,
  sub,
  color,
  variant,
  onClick,
}: {
  Icon: React.FC<{ className?: string }>
  label: string
  value: string
  sub: string
  color: string
  variant?: string
  onClick?: () => void
}) {
  return (
    <div
      className={`kpi-card !p-4 ${variant || ''}`}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={e => e.key === 'Enter' && onClick?.()}
      style={{ cursor: onClick ? 'pointer' : 'default' }}
    >
      <div className="flex items-center justify-between mb-2.5">
        <span className="kpi-icon-box"><Icon className="w-4 h-4" /></span>
        {onClick && <Icons.ArrowUpRight className="w-3.5 h-3.5 kpi-arrow" />}
      </div>
      <p className="font-mono text-xl sm:text-2xl font-extrabold leading-none" style={{ color }}>{value}</p>
      <div className="flex items-center justify-between gap-2 mt-2">
        <span className="text-[11px] font-semibold truncate" style={{ color: 'var(--color-text-secondary)' }}>{label}</span>
        <span className="text-[10px] font-mono shrink-0" style={{ color: 'var(--color-text-muted)' }}>{sub}</span>
      </div>
    </div>
  )
}
