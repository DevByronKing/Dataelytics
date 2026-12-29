import { useEffect } from 'react'
import type { Expedicao, ExpedicaoStats, ProducaoResumo, ProducaoCliente } from '../hooks/useData'
import { formatCanonicalEfficiency } from '../lib/requestGuard'

export type ModalVariant = 'total' | 'expedidos' | 'atrasados' | 'eficiencia' | 'andamento' | 'proximo' | 'no_prazo'

interface KPIDetailModalProps {
  variant: ModalVariant
  onClose: () => void
  expedicoes: Expedicao[]
  stats: ExpedicaoStats
  resumo: ProducaoResumo
  porCliente: ProducaoCliente[]
}

const STATUS_LABELS: Record<string, string> = {
  concluido: '✅ Concluído',
  atrasado: '🔴 Atrasado',
  proximo: '⚠️ Próximo',
  no_prazo: '🟢 No Prazo',
  pendente: '⏳ Pendente',
}

const MODAL_CONFIG: Record<ModalVariant, { icon: string; title: string; accent: string }> = {
  total: { icon: '📋', title: 'Detalhamento — Total Previsto', accent: 'var(--color-elis-teal)' },
  expedidos: { icon: '✅', title: 'Detalhamento — Expedidos', accent: 'var(--color-status-ok)' },
  atrasados: { icon: '🔴', title: 'Detalhamento — Atrasados', accent: 'var(--color-status-danger)' },
  eficiencia: { icon: '⚡', title: 'Detalhamento — Eficiência', accent: 'var(--color-status-warning)' },
  andamento: { icon: '🚀', title: 'Detalhamento — Andamento', accent: 'var(--color-status-info)' },
  proximo: { icon: '⚠️', title: 'Detalhamento — Próximos do Limite', accent: 'var(--color-status-warning)' },
  no_prazo: { icon: '🟢', title: 'Detalhamento — No Prazo', accent: 'var(--color-status-ok)' },
}

export default function KPIDetailModal({
  variant,
  onClose,
  expedicoes,
  stats,
  resumo,
  porCliente,
}: KPIDetailModalProps) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])

  const config = MODAL_CONFIG[variant]

  return (
    <div className="kpi-modal-overlay" onClick={onClose}>
      <div className="kpi-modal-container" onClick={(e) => e.stopPropagation()}>
        <div className="kpi-modal-header" style={{ borderBottomColor: config.accent + '33' }}>
          <h3>
            <span>{config.icon}</span>
            {config.title}
          </h3>
          <button className="modal-close-btn" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>

        <div className="kpi-modal-body">
          {variant === 'total' && (
            <TotalPrevistoContent expedicoes={expedicoes} stats={stats} />
          )}
          {variant === 'expedidos' && (
            <ExpedidosContent expedicoes={expedicoes} stats={stats} />
          )}
          {variant === 'atrasados' && (
            <AtrasadosContent expedicoes={expedicoes} stats={stats} />
          )}
          {variant === 'eficiencia' && (
            <EficienciaContent resumo={resumo} porCliente={porCliente} expedicoes={expedicoes} />
          )}
          {variant === 'andamento' && (
            <AndamentoContent expedicoes={expedicoes} stats={stats} />
          )}
          {variant === 'proximo' && (
            <StatusListContent expedicoes={expedicoes} statusTarget="proximo" emptyText="Nenhuma expedição próxima do limite de horário." />
          )}
          {variant === 'no_prazo' && (
            <StatusListContent expedicoes={expedicoes} statusTarget="no_prazo" emptyText="Nenhuma expedição dentro do prazo no momento." />
          )}
        </div>
      </div>
    </div>
  )
}

function MobileExpedicaoCards({ rows }: { rows: Expedicao[] }) {
  return (
    <div className="sm:hidden space-y-2.5">
      {rows.map(exp => (
        <div
          key={exp.id}
          className="p-3 rounded-xl space-y-1.5"
          style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-start justify-between gap-2">
            <span className="font-bold text-xs leading-snug" style={{ color: 'var(--color-text-primary)' }}>
              {exp.cliente}
            </span>
            <StatusBadge status={exp.status} />
          </div>
          <div className="grid grid-cols-3 gap-2 text-[11px] font-mono pt-1" style={{ color: 'var(--color-text-muted)' }}>
            <div>
              <span className="block text-[9px] uppercase">Prev.</span>
              <strong style={{ color: 'var(--color-text-primary)' }}>{exp.horario_planejado?.slice(0, 5)}</strong>
            </div>
            <div>
              <span className="block text-[9px] uppercase">Peso</span>
              <strong style={{ color: 'var(--color-text-primary)' }}>{exp.peso_previsto_kg.toLocaleString('pt-BR')} kg</strong>
            </div>
            <div>
              <span className="block text-[9px] uppercase">Turno</span>
              <strong className="capitalize" style={{ color: 'var(--color-text-primary)' }}>{exp.turno}</strong>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

/* ─── Total Previsto ─── */
function TotalPrevistoContent({ expedicoes, stats }: { expedicoes: Expedicao[]; stats: ExpedicaoStats }) {
  const sorted = [...expedicoes].sort((a, b) => a.horario_planejado.localeCompare(b.horario_planejado))

  return (
    <>
      <div className="kpi-modal-summary">
        <SummaryItem value={stats.total} label="Expedições" />
        <SummaryItem value={`${(stats.peso_previsto_total / 1000).toFixed(1)}t`} label="Peso Total" />
        <SummaryItem value={stats.concluidos} label="Concluídos" color="var(--color-status-ok)" />
        <SummaryItem value={stats.pendentes} label="Pendentes" color="var(--color-status-warning)" />
      </div>

      <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginBottom: '0.75rem' }}>
        Lista completa das expedições reais previstas para o dia selecionado, ordenadas por horário planejado.
      </p>

      {sorted.length > 0 && (
        <>
          <MobileExpedicaoCards rows={sorted} />
          <div className="hidden sm:block kpi-modal-table-wrap">
            <table className="kpi-modal-table">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Horário</th>
                  <th>Peso (kg)</th>
                  <th>Turno</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((exp) => (
                  <tr key={exp.id}>
                    <td style={{ color: 'var(--color-text-primary)', fontWeight: 500 }}>{exp.cliente}</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{exp.horario_planejado?.slice(0, 5)}</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{exp.peso_previsto_kg.toLocaleString('pt-BR')}</td>
                    <td style={{ textTransform: 'capitalize' }}>{exp.turno}</td>
                    <td>
                      <StatusBadge status={exp.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {sorted.length === 0 && <EmptyState text="Nenhuma expedição prevista para este dia." />}
    </>
  )
}

/* ─── Expedidos ─── */
function ExpedidosContent({ expedicoes, stats }: { expedicoes: Expedicao[]; stats: ExpedicaoStats }) {
  const concluidos = expedicoes
    .filter((e) => e.status === 'concluido')
    .sort((a, b) => (a.horario_real || '').localeCompare(b.horario_real || ''))

  const pesoExpedido = concluidos.reduce((sum, e) => sum + e.peso_expedido_kg, 0)
  const taxaConclusao = stats.total > 0 ? `${((stats.concluidos / stats.total) * 100).toFixed(1)}%` : 'Sem dados'

  return (
    <>
      <div className="kpi-modal-summary">
        <SummaryItem value={stats.concluidos} label="Expedidos" color="var(--color-status-ok)" />
        <SummaryItem value={`${(pesoExpedido / 1000).toFixed(1)}t`} label="Peso Expedido" />
        <SummaryItem value={taxaConclusao} label="Taxa Conclusão" color="var(--color-elis-teal)" />
        <SummaryItem value={stats.pendentes} label="Restantes" color="var(--color-status-warning)" />
      </div>

      {concluidos.length > 0 && (
        <>
          <div className="sm:hidden space-y-2.5">
            {concluidos.map(exp => {
              const noPrazo = !exp.horario_real || exp.horario_real.slice(0, 5) <= exp.horario_planejado.slice(0, 5)
              return (
                <div
                  key={exp.id}
                  className="p-3 rounded-xl space-y-1.5"
                  style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold text-xs" style={{ color: 'var(--color-text-primary)' }}>{exp.cliente}</span>
                    <span
                      className="status-badge"
                      style={{
                        background: noPrazo ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                        color: noPrazo ? 'var(--color-status-ok)' : 'var(--color-status-warning)',
                      }}
                    >
                      {noPrazo ? '✅ No prazo' : '⚠️ Atrasou'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
                    <div><span className="block text-[9px]">PREV</span>{exp.horario_planejado?.slice(0, 5)}</div>
                    <div><span className="block text-[9px]">REAL</span><strong style={{ color: 'var(--color-status-ok)' }}>{exp.horario_real?.slice(0, 5) || '—'}</strong></div>
                    <div><span className="block text-[9px]">PESO</span>{exp.peso_expedido_kg.toLocaleString('pt-BR')} kg</div>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="hidden sm:block kpi-modal-table-wrap">
            <table className="kpi-modal-table">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Planejado</th>
                  <th>Real</th>
                  <th>Peso (kg)</th>
                  <th>Pontualidade</th>
                </tr>
              </thead>
              <tbody>
                {concluidos.map((exp) => {
                  const noPrazo = !exp.horario_real || exp.horario_real.slice(0, 5) <= exp.horario_planejado.slice(0, 5)
                  return (
                    <tr key={exp.id}>
                      <td style={{ color: 'var(--color-text-primary)', fontWeight: 500 }}>{exp.cliente}</td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>{exp.horario_planejado?.slice(0, 5)}</td>
                      <td style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-status-ok)' }}>
                        {exp.horario_real?.slice(0, 5) || '—'}
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>
                        {exp.peso_expedido_kg.toLocaleString('pt-BR')}
                      </td>
                      <td>
                        <span
                          className="status-badge"
                          style={{
                            background: noPrazo ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                            color: noPrazo ? 'var(--color-status-ok)' : 'var(--color-status-warning)',
                          }}
                        >
                          {noPrazo ? '✅ No prazo' : '⚠️ Atrasou'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {concluidos.length === 0 && <EmptyState text="Nenhuma expedição concluída até o momento." />}
    </>
  )
}

/* ─── Atrasados ─── */
function AtrasadosContent({ expedicoes, stats }: { expedicoes: Expedicao[]; stats: ExpedicaoStats }) {
  const atrasados = expedicoes
    .filter((e) => e.status === 'atrasado')
    .sort((a, b) => a.horario_planejado.localeCompare(b.horario_planejado))

  const pesoAtrasado = atrasados.reduce((sum, e) => sum + e.peso_previsto_kg, 0)
  const taxaAtraso = stats.total > 0 ? `${((stats.atrasados / stats.total) * 100).toFixed(1)}%` : '0.0%'

  return (
    <>
      <div className="kpi-modal-summary">
        <SummaryItem value={stats.atrasados} label="Atrasados" color="var(--color-status-danger)" />
        <SummaryItem value={`${(pesoAtrasado / 1000).toFixed(1)}t`} label="Peso Pendente" />
        <SummaryItem value={taxaAtraso} label="Taxa de Atraso" color="var(--color-status-danger)" />
        <SummaryItem value={stats.total - stats.atrasados} label="Em Dia" color="var(--color-status-ok)" />
      </div>

      {atrasados.length > 0 && (
        <>
          <MobileExpedicaoCards rows={atrasados} />
          <div className="hidden sm:block kpi-modal-table-wrap">
            <table className="kpi-modal-table">
              <thead>
                <tr>
                  <th>Prioridade</th>
                  <th>Cliente</th>
                  <th>Planejado</th>
                  <th>Peso (kg)</th>
                  <th>Turno</th>
                </tr>
              </thead>
              <tbody>
                {atrasados.map((exp, idx) => (
                  <tr key={exp.id}>
                    <td>
                      <span
                        style={{
                          background: idx === 0 ? 'var(--color-status-danger)' : idx < 3 ? 'var(--color-status-warning)' : 'var(--color-surface-4)',
                          color: idx < 3 ? 'white' : 'var(--color-text-secondary)',
                          padding: '0.15rem 0.5rem',
                          borderRadius: '999px',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                        }}
                      >
                        #{idx + 1}
                      </span>
                    </td>
                    <td style={{ color: 'var(--color-text-primary)', fontWeight: 500 }}>{exp.cliente}</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{exp.horario_planejado?.slice(0, 5)}</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{exp.peso_previsto_kg.toLocaleString('pt-BR')}</td>
                    <td style={{ textTransform: 'capitalize' }}>{exp.turno}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {atrasados.length === 0 && <EmptyState text="🎉 Nenhuma expedição atrasada! Tudo em dia." />}
    </>
  )
}

/* ─── Eficiência (fonte canônica) ─── */
function EficienciaContent({
  resumo,
  porCliente,
}: {
  resumo: ProducaoResumo
  porCliente: ProducaoCliente[]
  expedicoes: Expedicao[]
}) {
  const hasEf = resumo.eficiencia_disponivel && resumo.eficiencia_pct !== null
  const efNum = hasEf ? (resumo.eficiencia_pct as number) : 0
  const efLabel = formatCanonicalEfficiency(resumo.eficiencia_pct, resumo.eficiencia_disponivel)
  const gap = Math.max(0, resumo.entrada_total - resumo.saida_total)
  const metaOk = hasEf && efNum >= 94

  return (
    <>
      <div className="kpi-modal-summary">
        <SummaryItem
          value={efLabel}
          label="Eficiência Oficial"
          color={!hasEf ? 'var(--color-text-muted)' : metaOk ? 'var(--color-status-ok)' : 'var(--color-status-danger)'}
        />
        <SummaryItem value={`${(resumo.entrada_total / 1000).toFixed(1)}t`} label="Recebido Sujo" />
        <SummaryItem value={`${(resumo.saida_total / 1000).toFixed(1)}t`} label="Expedido Limpo" color="var(--color-elis-teal)" />
        <SummaryItem value={`${(gap / 1000).toFixed(1)}t`} label="Em Processo" color="var(--color-status-warning)" />
      </div>

      <div
        style={{
          background: !hasEf ? 'rgba(59,130,246,0.08)' : metaOk ? 'rgba(16, 185, 129, 0.08)' : 'rgba(239, 68, 68, 0.08)',
          border: `1px solid ${!hasEf ? 'rgba(59,130,246,0.2)' : metaOk ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)'}`,
          borderRadius: '0.5rem',
          padding: '0.75rem 1rem',
          marginBottom: '1rem',
          fontSize: '0.8rem',
          color: !hasEf ? 'var(--color-text-secondary)' : metaOk ? 'var(--color-status-ok)' : 'var(--color-status-danger)',
        }}
      >
        {!hasEf ? (
          <>Sem apontamentos de entrada suja em producao_diaria para esta data/planta.</>
        ) : metaOk ? (
          <>
            ✅ Eficiência oficial <strong>{efLabel}</strong> acima da meta (≥94% — Roupa Limpa Expedida ÷ Roupa Suja Recebida).
          </>
        ) : (
          <>
            ⚠️ Eficiência oficial <strong>{efLabel}</strong> abaixo da meta (94%). Faltam{' '}
            <strong>{Math.ceil(Math.max(0, resumo.entrada_total * 0.94 - resumo.saida_total)).toLocaleString('pt-BR')} kg</strong> limpos expedidos.
          </>
        )}
      </div>

      <h4 style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginBottom: '0.5rem' }}>
        📦 Eficiência por Cliente (Roupa Limpa Expedida ÷ Roupa Suja Recebida)
      </h4>

      {porCliente.length > 0 && (
        <>
          <div className="sm:hidden space-y-2.5">
            {porCliente.map((c, idx) => {
              const ef = c.eficiencia ?? 0
              const hasClientEf = c.eficiencia_disponivel && c.eficiencia !== null
              const clientScale = Math.max(100, Math.ceil(ef / 10) * 10)
              const barColor =
                !hasClientEf
                  ? 'var(--color-text-muted)'
                  : ef >= 94
                  ? 'var(--color-status-ok)'
                  : ef > 0
                  ? 'var(--color-status-warning)'
                  : 'var(--color-text-muted)'
              return (
                <div
                  key={c.id || idx}
                  className="p-3 rounded-xl space-y-1.5"
                  style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
                >
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-xs font-bold" style={{ color: 'var(--color-text-primary)' }}>{c.cliente}</span>
                    <span className="text-xs font-mono font-bold" style={{ color: barColor }}>
                      {hasClientEf ? `${ef.toFixed(1)}%` : 'Sem entrada'}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
                    <span>Sujo: {c.entrada_real.toLocaleString('pt-BR')} kg</span>
                    <span>Limpo: {c.saida_real.toLocaleString('pt-BR')} kg</span>
                  </div>
                  {hasClientEf && (
                    <div className="progress-track" style={{ height: '8px' }}>
                      <div
                        className={`progress-fill ${ef >= 94 ? 'meta-ok' : ''}`}
                        style={{ width: `${Math.min(100, (ef / clientScale) * 100)}%`, height: '100%', borderRadius: '6px' }}
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={clientScale}
                        aria-valuenow={ef}
                      />
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <div className="hidden sm:block kpi-modal-table-wrap">
            <table className="kpi-modal-table">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Recebido Sujo (kg)</th>
                  <th>Expedido Limpo (kg)</th>
                  <th>Eficiência</th>
                </tr>
              </thead>
              <tbody>
                {porCliente.map((c, idx) => {
                  const ef = c.eficiencia ?? 0
                  const hasClientEf = c.eficiencia_disponivel && c.eficiencia !== null
                  const clientScale = Math.max(100, Math.ceil(ef / 10) * 10)
                  const barColor =
                    !hasClientEf
                      ? 'var(--color-text-muted)'
                      : ef >= 94
                      ? 'var(--color-status-ok)'
                      : ef > 0
                      ? 'var(--color-status-warning)'
                      : 'var(--color-surface-4)'
                  return (
                    <tr key={c.id || idx}>
                      <td style={{ color: 'var(--color-text-primary)', fontWeight: 500 }}>{c.cliente}</td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>{c.entrada_real.toLocaleString('pt-BR')}</td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>{c.saida_real.toLocaleString('pt-BR')}</td>
                      <td className="whitespace-nowrap">
                        <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: barColor }}>
                          {hasClientEf ? `${ef.toFixed(1)}%` : 'Sem entrada'}
                        </span>
                        {hasClientEf && (
                          <div className="modal-eff-bar" role="progressbar" aria-valuemin={0} aria-valuemax={clientScale} aria-valuenow={ef}>
                            <div
                              className="modal-eff-bar-fill"
                              style={{ width: `${Math.min(100, (ef / clientScale) * 100)}%`, background: barColor }}
                            />
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {porCliente.length === 0 && <EmptyState text="Sem cargas reais para este dia." />}
    </>
  )
}

/* ─── Andamento ─── */
function AndamentoContent({ expedicoes, stats }: { expedicoes: Expedicao[]; stats: ExpedicaoStats }) {
  const emAndamento = expedicoes
    .filter((e) => e.status !== 'concluido')
    .sort((a, b) => a.horario_planejado.localeCompare(b.horario_planejado))

  const andamentoPct = stats.total > 0 ? `${((stats.concluidos / stats.total) * 100).toFixed(1)}%` : 'Sem dados'

  return (
    <>
      <div className="kpi-modal-summary">
        <SummaryItem value={andamentoPct} label="Concluído" color="var(--color-status-info)" />
        <SummaryItem value={stats.concluidos} label="Expedidos" color="var(--color-status-ok)" />
        <SummaryItem value={stats.pendentes} label="Pendentes" color="var(--color-status-warning)" />
        <SummaryItem value={stats.total} label="Total Previsto" />
      </div>

      {emAndamento.length > 0 && (
        <>
          <MobileExpedicaoCards rows={emAndamento} />
          <div className="hidden sm:block kpi-modal-table-wrap">
            <table className="kpi-modal-table">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Horário Previsto</th>
                  <th>Peso (kg)</th>
                  <th>Turno</th>
                  <th>Status Atual</th>
                </tr>
              </thead>
              <tbody>
                {emAndamento.map((exp) => (
                  <tr key={exp.id}>
                    <td style={{ color: 'var(--color-text-primary)', fontWeight: 500 }}>{exp.cliente}</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{exp.horario_planejado?.slice(0, 5)}</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{exp.peso_previsto_kg.toLocaleString('pt-BR')}</td>
                    <td style={{ textTransform: 'capitalize' }}>{exp.turno}</td>
                    <td>
                      <StatusBadge status={exp.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {emAndamento.length === 0 && <EmptyState text="🚀 Nenhuma atividade pendente para este filtro." />}
    </>
  )
}

/* ─── Generic Status List ─── */
function StatusListContent({ expedicoes, statusTarget, emptyText }: { expedicoes: Expedicao[]; statusTarget: string; emptyText: string }) {
  const filtered = expedicoes
    .filter((e) => e.status === statusTarget)
    .sort((a, b) => a.horario_planejado.localeCompare(b.horario_planejado))

  return (
    <>
      {filtered.length > 0 && (
        <>
          <MobileExpedicaoCards rows={filtered} />
          <div className="hidden sm:block kpi-modal-table-wrap">
            <table className="kpi-modal-table">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Horário Previsto</th>
                  <th>Peso (kg)</th>
                  <th>Turno</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((exp) => (
                  <tr key={exp.id}>
                    <td style={{ color: 'var(--color-text-primary)', fontWeight: 500 }}>{exp.cliente}</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{exp.horario_planejado?.slice(0, 5)}</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{exp.peso_previsto_kg.toLocaleString('pt-BR')}</td>
                    <td style={{ textTransform: 'capitalize' }}>{exp.turno}</td>
                    <td>
                      <StatusBadge status={exp.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {filtered.length === 0 && <EmptyState text={emptyText} />}
    </>
  )
}

function SummaryItem({ value, label, color }: { value: string | number; label: string; color?: string }) {
  return (
    <div className="kpi-modal-summary-item">
      <span className="summary-value" style={color ? { color } : undefined}>
        {value}
      </span>
      <span className="summary-label">{label}</span>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`status-badge badge-${status}`}>
      {STATUS_LABELS[status] || status}
    </span>
  )
}

function EmptyState({ text }: { text: string }) {
  return (
    <div
      style={{
        textAlign: 'center',
        padding: '2rem',
        color: 'var(--color-text-muted)',
        fontSize: '0.875rem',
      }}
    >
      {text}
    </div>
  )
}
