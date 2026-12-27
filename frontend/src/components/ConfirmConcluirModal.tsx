import { useEffect, useState } from 'react'

export interface ConfirmConcluirTarget {
  id: string
  cliente: string
  horario_planejado?: string
  peso_previsto_kg: number
  origemLabel?: string
}

interface ConfirmConcluirModalProps {
  target: ConfirmConcluirTarget | null
  entradaPlantaKg?: number
  onCancel: () => void
  onConfirm: (id: string, pesoConfirmadoKg: number) => Promise<void> | void
}

export default function ConfirmConcluirModal({
  target,
  entradaPlantaKg = 0,
  onCancel,
  onConfirm,
}: ConfirmConcluirModalProps) {
  const [pesoKg, setPesoKg] = useState<number>(0)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (target) {
      setPesoKg(Math.max(1, Math.round(target.peso_previsto_kg || 0)))
      setSubmitting(false)
    }
  }, [target])

  useEffect(() => {
    if (!target) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onCancel()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [target, submitting, onCancel])

  if (!target) return null

  const ganhoEficienciaPct =
    entradaPlantaKg > 0 ? +((pesoKg / entradaPlantaKg) * 100).toFixed(1) : null

  const handleConfirm = async () => {
    if (submitting) return
    setSubmitting(true)
    try {
      await onConfirm(target.id, pesoKg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="kpi-modal-overlay" onClick={() => !submitting && onCancel()}>
      <div
        className="kpi-modal-container"
        style={{ maxWidth: '480px' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="kpi-modal-header">
          <div>
            <h3>✅ Confirmar Conclusão de Rota</h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
              {target.origemLabel || 'Baixa auditada integrada à Eficiência da Planta'}
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            disabled={submitting}
            onClick={onCancel}
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>

        <div className="kpi-modal-body space-y-4">
          <div
            className="p-3.5 rounded-xl space-y-1.5"
            style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] uppercase font-bold" style={{ color: 'var(--color-text-muted)' }}>
                  Cliente / Contrato
                </p>
                <p className="text-base font-bold" style={{ color: 'var(--color-text-primary)' }}>
                  {target.cliente}
                </p>
              </div>
              {target.horario_planejado && (
                <span
                  className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg shrink-0"
                  style={{ background: 'var(--color-surface-3)', color: 'var(--color-elis-teal)' }}
                >
                  Janela {target.horario_planejado.slice(0, 5)}
                </span>
              )}
            </div>
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
              Volume previsto em contrato:{' '}
              <strong className="font-mono">{(target.peso_previsto_kg || 0).toLocaleString('pt-BR')} kg</strong>
            </p>
          </div>

          <div>
            <label
              className="block text-[11px] font-bold uppercase tracking-wider mb-1.5"
              style={{ color: 'var(--color-text-muted)' }}
            >
              Peso Efetivamente Expedido (kg)
            </label>
            <input
              type="number"
              min={1}
              max={50000}
              step={10}
              value={pesoKg}
              onChange={e => setPesoKg(Math.max(1, Number(e.target.value)))}
              className="w-full rounded-xl p-3 text-sm font-mono font-bold outline-none"
              style={{
                background: 'var(--color-surface-2)',
                border: '1.5px solid rgba(0, 155, 152, 0.35)',
                color: 'var(--color-text-primary)',
              }}
            />
            <p className="text-[11px] mt-1 font-mono" style={{ color: 'var(--color-text-muted)' }}>
              Contagem de peças RFID indisponível (sem fonte RFID configurada).
            </p>
          </div>

          <div
            className="p-3 rounded-xl text-xs space-y-1"
            style={{
              background: 'rgba(16, 185, 129, 0.10)',
              border: '1px solid rgba(16, 185, 129, 0.28)',
              color: 'var(--color-text-secondary)',
            }}
          >
            <p className="font-bold" style={{ color: 'var(--color-status-ok)' }}>
              🔄 Sincronização Automática em Ciclo Fechado
            </p>
            <p className="leading-relaxed">
              Ao confirmar, esta carga é baixada no banco e soma imediatamente{' '}
              <strong className="font-mono">+{pesoKg.toLocaleString('pt-BR')} kg</strong> de saída no Dashboard,
              Eficiência da Planta, RFID e Modo TV
              {ganhoEficienciaPct !== null ? (
                <>
                  {' '}
                  (impacto direto de <strong className="font-mono">+{ganhoEficienciaPct}%</strong> na eficiência do dia).
                </>
              ) : (
                '.'
              )}
            </p>
          </div>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onCancel}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold"
              style={{
                background: 'var(--color-surface-3)',
                color: 'var(--color-text-secondary)',
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirm}
              className="px-5 py-2.5 rounded-xl text-xs font-bold text-white shadow-lg transition-transform hover:scale-[1.02] disabled:opacity-50"
              style={{ background: 'var(--color-verde-sustentavel-dark)' }}
            >
              {submitting ? 'Sincronizando baixa...' : '✅ Confirmar Conclusão da Rota'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
