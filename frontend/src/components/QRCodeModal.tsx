import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import type { Expedicao } from '../hooks/useData'
import { useOperational } from '../contexts/OperationalContext'
import { useToast } from '../contexts/ToastContext'

interface QRCodeModalProps {
  onClose: () => void
  expedicoes: Expedicao[]
  selectedDate: string
  initialExpId?: string
}

export default function QRCodeModal({
  onClose,
  expedicoes,
  selectedDate,
  initialExpId = '',
}: QRCodeModalProps) {
  const { selectedPlantFilter } = useOperational()
  const pendingOrAll = useMemo(() => {
    const pendentes = expedicoes.filter(e => e.status !== 'concluido')
    return pendentes.length > 0 ? pendentes : expedicoes
  }, [expedicoes])

  const [selectedExpId, setSelectedExpId] = useState<string>(
    initialExpId || pendingOrAll[0]?.id || ''
  )
  const [svgMarkup, setSvgMarkup] = useState<string>('')
  const toast = useToast()

  const selectedLoad = expedicoes.find(e => e.id === selectedExpId)

  const relativePath = useMemo(() => {
    const params = new URLSearchParams()
    if (selectedExpId) params.set('exp', selectedExpId)
    if (selectedDate) params.set('date', selectedDate)
    const plantaQr = selectedLoad?.planta || selectedPlantFilter
    if (plantaQr) params.set('planta', plantaQr)
    const qs = params.toString()
    return `/motorista${qs ? `?${qs}` : ''}`
  }, [selectedExpId, selectedDate, selectedLoad?.planta, selectedPlantFilter])

  const fullUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://datalytics.vercel.app'
    return `${origin}${relativePath}`
  }, [relativePath])

  useEffect(() => {
    let active = true
    QRCode.toString(fullUrl, {
      type: 'svg',
      margin: 1,
      width: 220,
      color: {
        dark: '#002D72',
        light: '#FFFFFF',
      },
    })
      .then(svg => {
        if (active) setSvgMarkup(svg)
      })
      .catch(() => {
        if (active) setSvgMarkup('')
      })
    return () => {
      active = false
    }
  }, [fullUrl])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="kpi-modal-overlay" onClick={onClose}>
      <div
        className="kpi-modal-container"
        style={{ maxWidth: '460px' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="kpi-modal-header">
          <div>
            <h3>📱 Acesso Mobile Rápido — App Motorista</h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
              Aponte a câmera do celular para realizar check-in e baixa real no banco
            </p>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>

        <div className="kpi-modal-body space-y-4">
          {expedicoes.length > 0 && (
            <div>
              <label
                className="block text-[11px] font-bold uppercase tracking-wider mb-1.5"
                style={{ color: 'var(--color-text-muted)' }}
              >
                Rota / Carga Vinculada ao QR Code
              </label>
              <select
                value={selectedExpId}
                onChange={e => setSelectedExpId(e.target.value)}
                className="w-full rounded-xl p-2.5 text-xs font-semibold outline-none"
                style={{
                  background: 'var(--color-surface-2)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--color-text-primary)',
                }}
              >
                <option value="">📋 Todas as paradas do dia ({expedicoes.length} rotas)</option>
                {expedicoes.map(e => (
                  <option key={e.id} value={e.id}>
                    {e.status === 'concluido' ? '✓' : e.status === 'atrasado' ? '🔴' : '🚚'} {e.cliente} —{' '}
                    {e.horario_planejado?.slice(0, 5)} ({(e.peso_previsto_kg || 0).toLocaleString('pt-BR')} kg)
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Scannable Vector QR Box */}
          <div className="flex flex-col items-center justify-center p-4 rounded-2xl bg-white shadow-inner mx-auto max-w-[260px]">
            {svgMarkup ? (
              <div
                className="w-48 h-48 [&>svg]:w-full [&>svg]:h-full"
                dangerouslySetInnerHTML={{ __html: svgMarkup }}
              />
            ) : (
              <div className="w-48 h-48 flex items-center justify-center text-xs text-slate-500">
                Gerando QR Code...
              </div>
            )}
            <p className="text-[11px] font-bold text-[#002D72] mt-2 text-center">
              {selectedLoad ? selectedLoad.cliente : 'Romaneio Digital Last-Mile Elis'}
            </p>
            {selectedLoad && (
              <p className="text-[10px] font-mono text-slate-500">
                Janela {selectedLoad.horario_planejado?.slice(0, 5)} • {(selectedLoad.peso_previsto_kg || 0).toLocaleString('pt-BR')} kg
              </p>
            )}
          </div>

          <div
            className="p-2.5 rounded-xl flex items-center justify-between gap-2 text-[11px] font-mono"
            style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
          >
            <span className="truncate" style={{ color: 'var(--color-text-secondary)' }}>
              {fullUrl}
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(fullUrl)
                toast.info('Link copiado!', 'Cole ou envie para qualquer smartphone.')
              }}
              className="px-2.5 py-1 rounded-lg text-[10px] font-sans font-bold shrink-0"
              style={{ background: 'var(--color-surface-3)', color: 'var(--color-elis-teal)' }}
            >
              Copiar
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="py-2.5 px-4 rounded-xl text-xs font-semibold"
              style={{ background: 'var(--color-surface-3)', color: 'var(--color-text-secondary)' }}
            >
              Fechar
            </button>
            <Link
              to={relativePath}
              onClick={onClose}
              className="py-2.5 px-4 rounded-xl text-xs font-bold text-white text-center no-underline shadow-md"
              style={{ background: 'var(--color-elis-teal)' }}
            >
              📱 Abrir App Motorista →
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
