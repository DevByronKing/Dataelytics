import type { Expedicao } from '../hooks/useData'

interface GanttTimelineProps {
  expedicoes: Expedicao[]
}

function timeToMinutes(timeStr: string, startHour: number): number {
  const clean = (timeStr || '08:00').slice(0, 5)
  const [hStr, mStr] = clean.split(':')
  const h = Number(hStr) || 0
  const m = Number(mStr) || 0
  return (h - startHour) * 60 + m
}

function minutesToHHMM(totalMinutesFromStart: number, startHour: number): string {
  const abs = startHour * 60 + totalMinutesFromStart
  const h = Math.floor(abs / 60) % 24
  const m = abs % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

const STATUS_STYLE: Record<string, { label: string; color: string; bg: string }> = {
  concluido: { label: 'Concluída', color: '#10b981', bg: 'rgba(16,185,129,0.20)' },
  atrasado:  { label: 'Atrasada',  color: '#ef4444', bg: 'rgba(239,68,68,0.22)' },
  proximo:   { label: 'Próxima',   color: '#f59e0b', bg: 'rgba(245,158,11,0.20)' },
  no_prazo:  { label: 'No Prazo',  color: '#009B98', bg: 'rgba(0,155,152,0.20)' },
  pendente:  { label: 'Pendente',  color: '#64748b', bg: 'rgba(100,116,139,0.20)' },
}

export default function GanttTimeline({ expedicoes }: GanttTimelineProps) {
  const startHour = 6
  const endHour = 22
  const totalHours = endHour - startHour
  const totalMins = totalHours * 60

  const timeLabels = Array.from({ length: Math.floor(totalHours / 2) + 1 }, (_, i) => {
    const hour = startHour + i * 2
    return `${String(hour).padStart(2, '0')}:00`
  })

  const sorted = [...expedicoes].sort((a, b) =>
    (a.horario_planejado || '').localeCompare(b.horario_planejado || '')
  )

  return (
    <div className="card-glass p-4 sm:p-6 rounded-xl w-full overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 mb-4 sm:mb-6">
        <div>
          <h3 className="font-bold text-sm sm:text-lg m-0" style={{ color: 'var(--color-text-primary)' }}>
            Linha do Tempo (Gantt) — Janelas Reais do Dia
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
            Baseado em <code className="font-mono">expedicao_diaria</code> (janela estimada de 60 min por saída)
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-[11px] font-medium">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#10b981' }} /> Concluída
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#009B98' }} /> No Prazo
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#f59e0b' }} /> Próxima
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#ef4444' }} /> Atrasada
          </span>
        </div>
      </div>

      {sorted.length === 0 ? (
        <div
          className="p-8 rounded-xl text-center text-xs"
          style={{ background: 'var(--color-surface-2)', color: 'var(--color-text-muted)' }}
        >
          Nenhuma expedição real programada para exibir na linha do tempo nesta data/planta.
        </div>
      ) : (
        <>
          {/* Mobile Vertical Timeline (< 768px — zero horizontal clipping) */}
          <div className="md:hidden space-y-2.5">
            {sorted.map(exp => {
              const st = STATUS_STYLE[exp.status] || STATUS_STYLE.pendente
              const hPlan = (exp.horario_planejado || '').slice(0, 5)
              const hReal = exp.horario_real?.slice(0, 5)
              return (
                <div
                  key={exp.id}
                  className="p-3 rounded-xl space-y-1.5"
                  style={{
                    background: 'var(--color-surface-2)',
                    borderLeft: `4px solid ${st.color}`,
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold text-xs leading-snug" style={{ color: 'var(--color-text-primary)' }}>
                      {exp.cliente}
                    </span>
                    <span
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0"
                      style={{ background: st.bg, color: st.color }}
                    >
                      {st.label}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
                    <span>
                      Janela: <strong style={{ color: 'var(--color-text-primary)' }}>{hPlan}</strong>
                      {hReal ? ` • Real: ${hReal}` : ''}
                    </span>
                    <span>{(exp.peso_previsto_kg || 0).toLocaleString('pt-BR')} kg</span>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Desktop Horizontal Gantt (>= 768px) */}
          <div className="hidden md:block overflow-x-auto pb-1">
            <div className="min-w-[680px] relative">
              <div className="flex border-b pb-2 mb-2 ml-44" style={{ borderColor: 'var(--border-subtle)' }}>
                {timeLabels.map(time => (
                  <div key={time} className="flex-1 text-[10px] font-mono text-left" style={{ color: 'var(--color-text-muted)' }}>
                    {time}
                  </div>
                ))}
              </div>

              <div className="absolute top-8 bottom-0 left-44 right-0 flex pointer-events-none opacity-10">
                {timeLabels.slice(0, -1).map((_, idx) => (
                  <div key={idx} className="flex-1 border-l" style={{ borderColor: 'var(--color-text-primary)' }} />
                ))}
                <div className="border-l" style={{ borderColor: 'var(--color-text-primary)' }} />
              </div>

              <div className="space-y-3 py-2">
                {sorted.map(exp => {
                  const st = STATUS_STYLE[exp.status] || STATUS_STYLE.pendente
                  const startMins = Math.max(0, Math.min(totalMins - 30, timeToMinutes(exp.horario_planejado, startHour)))
                  const endMins = Math.min(totalMins, startMins + 60)
                  const leftPct = (startMins / totalMins) * 100
                  const widthPct = Math.max(6, ((endMins - startMins) / totalMins) * 100)
                  const startLabel = (exp.horario_planejado || '').slice(0, 5)
                  const endLabel = minutesToHHMM(endMins, startHour)

                  return (
                    <div key={exp.id} className="flex items-center relative">
                      <div className="w-44 flex-shrink-0 pr-3 min-w-0">
                        <div className="font-bold text-xs truncate" style={{ color: 'var(--color-text-primary)' }}>
                          {exp.cliente}
                        </div>
                        <div className="text-[10px] font-mono truncate" style={{ color: 'var(--color-text-muted)' }}>
                          {(exp.peso_previsto_kg || 0).toLocaleString('pt-BR')} kg • {st.label}
                        </div>
                      </div>

                      <div
                        className="flex-1 relative h-10 rounded-lg overflow-hidden border"
                        style={{ background: 'rgba(255,255,255,0.03)', borderColor: 'var(--border-subtle)' }}
                      >
                        <div
                          className="absolute top-1 bottom-1 rounded-md shadow-sm flex items-center px-2.5"
                          style={{
                            left: `${leftPct}%`,
                            width: `${Math.min(100 - leftPct, widthPct)}%`,
                            backgroundColor: st.bg,
                            border: `1.5px solid ${st.color}`,
                          }}
                          title={`${exp.cliente}: ${startLabel} - ${endLabel} (${st.label})`}
                        >
                          <span className="text-[10px] font-bold font-mono whitespace-nowrap overflow-hidden text-ellipsis" style={{ color: st.color }}>
                            {startLabel}{exp.horario_real ? ` (real ${exp.horario_real.slice(0, 5)})` : ''}
                          </span>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
