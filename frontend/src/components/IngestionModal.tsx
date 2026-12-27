import React, { useEffect, useRef, useState } from 'react'
import { apiFetch, triggerGlobalRefresh } from '../lib/supabase'
import { exportToExcel } from '../lib/exportUtils'
import { useToast } from '../contexts/ToastContext'

import { useOperational } from '../contexts/OperationalContext'

interface IngestionModalProps {
  onClose: () => void
  defaultTab?: 'excel' | 'coala'
}

export default function IngestionModal({ onClose, defaultTab = 'excel' }: IngestionModalProps) {
  const { selectedDate, selectedPlantFilter } = useOperational()
  const [tab, setTab] = useState<'excel' | 'coala'>(defaultTab)
  const [targetType, setTargetType] = useState<'expedicao' | 'producao'>('expedicao')
  const [uploading, setUploading] = useState(false)
  const [syncingCoala, setSyncingCoala] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const toast = useToast()

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  const handleDownloadTemplate = () => {
    if (targetType === 'expedicao') {
      exportToExcel(
        [
          { cliente: 'Hospital Sírio Libanês', horario_planejado: '14:30', peso_previsto_kg: 2450, turno: 'tarde' },
          { cliente: "Rede D'Or São Luiz", horario_planejado: '15:15', peso_previsto_kg: 1980, turno: 'tarde' },
          { cliente: 'Hotel Executivo Faria Lima', horario_planejado: '16:40', peso_previsto_kg: 1120, turno: 'tarde' },
        ],
        'modelo_expedicao_dataelytics.xlsx',
        'Expedicao'
      )
      toast.info('Planilha modelo gerada', 'Arquivo modelo_expedicao_dataelytics.xlsx baixado.')
    } else {
      exportToExcel(
        [
          { cliente: 'Geral Planta', tipo: 'entrada', peso_kg: 4200, turno: 'tarde' },
          { cliente: 'Hospital Sírio Libanês', tipo: 'saida', peso_kg: 2450, turno: 'tarde' },
          { cliente: "Rede D'Or São Luiz", tipo: 'saida', peso_kg: 1650, turno: 'tarde' },
        ],
        'modelo_producao_dataelytics.xlsx',
        'Producao'
      )
      toast.info('Planilha modelo gerada', 'Arquivo modelo_producao_dataelytics.xlsx baixado.')
    }
  }

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const params = new URLSearchParams()
      if (selectedDate) params.set('target_date', selectedDate)
      if (selectedPlantFilter) params.set('planta', selectedPlantFilter)
      const qs = params.toString() ? `?${params.toString()}` : ''
      const baseEndpoint = targetType === 'expedicao' ? '/ingestao/excel' : '/ingestao/excel-producao'
      const res = await apiFetch<{ message: string; data: { total_importados: number } }>(`${baseEndpoint}${qs}`, {
        method: 'POST',
        body: formData,
      })
      triggerGlobalRefresh()
      toast.success('Importação concluída!', res.message)
      onClose()
    } catch (e) {
      toast.error('Falha na importação da planilha', e instanceof Error ? e.message : 'Verifique as colunas do arquivo.')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleCoalaSync = async () => {
    setSyncingCoala(true)
    try {
      const res = await apiFetch<{ message: string }>('/ingestao/mock-coala?force_batch=true', {
        method: 'POST',
      })
      triggerGlobalRefresh()
      toast.info('Lote demonstrativo gravado (origem=mock)', res.message)
      onClose()
    } catch (e) {
      toast.error('Falha ao gravar simulação COALA', e instanceof Error ? e.message : 'Tente novamente.')
    } finally {
      setSyncingCoala(false)
    }
  }

  return (
    <div className="kpi-modal-overlay" onClick={onClose}>
      <div className="kpi-modal-container" style={{ maxWidth: '580px' }} onClick={e => e.stopPropagation()}>
        <div className="kpi-modal-header">
          <h3>
            <span>🔄</span>
            Hub de Ingestão Desacoplada (COALA & Excel)
          </h3>
          <button className="modal-close-btn" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>

        <div className="kpi-modal-body space-y-5">
          {/* Architecture Isolation Banner */}
          <div
            className="p-3.5 rounded-xl flex items-start gap-3"
            style={{
              background: 'rgba(0, 155, 152, 0.08)',
              border: '1px solid rgba(0, 155, 152, 0.25)',
            }}
          >
            <span className="text-lg">🛡️</span>
            <div className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              <strong style={{ color: 'var(--color-elis-teal)' }}>Isolamento Garantido (Zero Acesso Direto ao Banco COALA):</strong>{' '}
              os dados entram via lotes de API/mensageria ou importação de planilhas operacionais, preservando 100% da performance do ERP legado da Elis.
            </div>
          </div>

          {/* Mode Tabs */}
          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2 p-1 rounded-xl"
            style={{ background: 'var(--color-surface-3)' }}
          >
            <button
              onClick={() => setTab('excel')}
              className="py-2 px-3 rounded-lg text-xs font-bold transition-all"
              style={{
                background: tab === 'excel' ? 'var(--color-elis-teal)' : 'transparent',
                color: tab === 'excel' ? '#ffffff' : 'var(--color-text-secondary)',
              }}
            >
              📊 Importar Planilha (.xlsx)
            </button>
            <button
              onClick={() => setTab('coala')}
              className="py-2 px-3 rounded-lg text-xs font-bold transition-all"
              style={{
                background: tab === 'coala' ? 'var(--color-elis-teal)' : 'transparent',
                color: tab === 'coala' ? '#ffffff' : 'var(--color-text-secondary)',
              }}
            >
              🔌 Conector API COALA (Lote)
            </button>
          </div>

          {tab === 'excel' ? (
            <div className="space-y-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider mb-2" style={{ color: 'var(--color-text-muted)' }}>
                  1. Destino dos Dados
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    onClick={() => setTargetType('expedicao')}
                    className="p-3 rounded-xl text-left transition-all"
                    style={{
                      background: 'var(--color-surface-2)',
                      border: `1.5px solid ${targetType === 'expedicao' ? 'var(--color-elis-teal)' : 'var(--border-subtle)'}`,
                    }}
                  >
                    <p className="text-xs font-bold" style={{ color: 'var(--color-text-primary)' }}>🚚 Programação de Expedição</p>
                    <p className="text-[10px] mt-1 font-mono break-words" style={{ color: 'var(--color-text-muted)' }}>
                      cliente, horario_planejado, peso_previsto_kg, turno
                    </p>
                  </button>
                  <button
                    onClick={() => setTargetType('producao')}
                    className="p-3 rounded-xl text-left transition-all"
                    style={{
                      background: 'var(--color-surface-2)',
                      border: `1.5px solid ${targetType === 'producao' ? 'var(--color-elis-teal)' : 'var(--border-subtle)'}`,
                    }}
                  >
                    <p className="text-xs font-bold" style={{ color: 'var(--color-text-primary)' }}>🏭 Pesagem de Produção</p>
                    <p className="text-[10px] mt-1 font-mono break-words" style={{ color: 'var(--color-text-muted)' }}>
                      cliente, tipo (entrada/saida), peso_kg, turno
                    </p>
                  </button>
                </div>
              </div>

              <div
                className="border-2 border-dashed rounded-2xl p-4 sm:p-6 text-center transition-colors cursor-pointer"
                style={{
                  borderColor: 'rgba(0, 155, 152, 0.35)',
                  background: 'var(--color-surface-2)',
                }}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={e => e.preventDefault()}
                onDrop={e => {
                  e.preventDefault()
                  handleFileUpload(e.dataTransfer.files?.[0])
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={e => handleFileUpload(e.target.files?.[0])}
                />
                <div className="text-3xl mb-2">📥</div>
                <p className="text-xs sm:text-sm font-bold" style={{ color: 'var(--color-text-primary)' }}>
                  {uploading ? 'Processando planilha...' : 'Toque para selecionar ou arraste sua planilha .xlsx'}
                </p>
                <p className="text-[11px] sm:text-xs mt-1" style={{ color: 'var(--color-text-muted)' }}>
                  Cálculo automático de semáforo de SLA (BRT) na importação • Máx. 10 MB
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="px-3.5 py-2.5 sm:py-2 rounded-lg text-xs font-bold transition-colors text-center"
                  style={{
                    background: 'var(--color-surface-3)',
                    color: 'var(--color-elis-teal)',
                    border: '1px solid rgba(0, 155, 152, 0.25)',
                  }}
                >
                  📄 Baixar Planilha Modelo (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-center"
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  Fechar
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div
                className="p-3.5 sm:p-4 rounded-xl space-y-2.5"
                style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold" style={{ color: 'var(--color-text-primary)' }}>
                    Simulação Demonstrativa de Lote COALA
                  </span>
                  <span
                    className="text-[10px] font-mono px-2 py-0.5 rounded-full font-bold"
                    style={{ background: 'rgba(245,158,11,0.16)', color: 'var(--color-status-warning)' }}
                  >
                    ORIGEM: MOCK
                  </span>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                  Este botão grava registros demonstrativos com <code className="font-mono">origem=&apos;mock&apos;</code>{' '}
                  e marca <code className="font-mono">[MOCK_DEMO]</code>. Eles ficam <strong>isolados dos KPIs reais</strong>{' '}
                  e não afetam a Eficiência da Planta nem o Farol real.
                </p>
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5">
                <button
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-lg text-xs font-semibold"
                  style={{
                    background: 'var(--color-surface-3)',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  Cancelar
                </button>
                <button
                  disabled={syncingCoala}
                  onClick={handleCoalaSync}
                  className="px-5 py-2.5 rounded-lg text-xs font-bold text-white transition-transform hover:scale-105 disabled:opacity-50"
                  style={{ background: 'var(--color-elis-teal)' }}
                >
                  {syncingCoala ? 'Gravando simulação...' : '🧪 Gravar Lote Demonstrativo (mock)'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
