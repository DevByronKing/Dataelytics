import { useOperational } from '../contexts/OperationalContext'
import type { QualidadeDados } from '../hooks/useData'

const GRID_COLS_MAP: Record<number, string> = {
  2: 'lg:grid-cols-2',
  3: 'lg:grid-cols-3',
  4: 'lg:grid-cols-4',
  5: 'lg:grid-cols-5',
}

export function OperationalSyncBanner({
  loading,
  refreshing,
  moduleName,
}: {
  loading?: boolean
  refreshing?: boolean
  moduleName?: string
}) {
  const { isCustomDate, dateDisplayLabel, resetToToday, selectedPlant } = useOperational()

  if (!loading && !refreshing && !isCustomDate) return null

  return (
    <div
      className="rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs transition-all"
      style={{
        background: loading
          ? 'rgba(0, 155, 152, 0.12)'
          : isCustomDate
          ? 'rgba(59, 130, 246, 0.10)'
          : 'var(--color-surface-2)',
        border: `1px solid ${
          loading
            ? 'rgba(0, 155, 152, 0.35)'
            : isCustomDate
            ? 'rgba(59, 130, 246, 0.30)'
            : 'var(--border-subtle)'
        }`,
      }}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {loading || refreshing ? (
          <span
            className="w-3.5 h-3.5 rounded-full border-2 border-t-transparent animate-spin shrink-0"
            style={{ borderColor: 'var(--color-elis-teal)', borderTopColor: 'transparent' }}
          />
        ) : (
          <span className="text-sm shrink-0">📅</span>
        )}
        <span className="font-medium leading-snug" style={{ color: 'var(--color-text-primary)' }}>
          {loading ? (
            <>
              Carregando {moduleName || 'dados operacionais'} de <strong>{dateDisplayLabel}</strong> ({selectedPlant.name})...
            </>
          ) : refreshing ? (
            <>
              Atualizando dados • <strong>{dateDisplayLabel}</strong>
            </>
          ) : (
            <>
              Data ativa no sistema: <strong>{dateDisplayLabel}</strong> ({selectedPlant.name})
            </>
          )}
        </span>
      </div>

      {isCustomDate && !loading && (
        <button
          type="button"
          onClick={resetToToday}
          className="px-2.5 py-1 rounded-lg text-[11px] font-bold transition-transform hover:scale-105 shrink-0"
          style={{
            background: 'var(--color-elis-teal)',
            color: '#fff',
          }}
        >
          Voltar para Hoje
        </button>
      )}
    </div>
  )
}

export function OperationalErrorAlert({
  error,
  onRetry,
  contextLabel,
}: {
  error: string | null | undefined
  onRetry?: () => void
  contextLabel?: string
}) {
  if (!error) return null

  return (
    <div
      className="rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      style={{
        background: 'rgba(239, 68, 68, 0.12)',
        border: '1px solid rgba(239, 68, 68, 0.35)',
      }}
      role="alert"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <span className="text-lg shrink-0">⚠️</span>
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-bold text-red-400">
            Erro ao carregar {contextLabel || 'dados da API'}
          </p>
          <p className="text-xs mt-0.5 break-words" style={{ color: 'var(--color-text-secondary)' }}>
            {error}
          </p>
        </div>
      </div>

      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3.5 py-2 rounded-lg text-xs font-bold text-white shrink-0"
          style={{ background: 'var(--color-status-danger)' }}
        >
          Tentar novamente
        </button>
      )}
    </div>
  )
}

export function OperationalDataQualityBanner({
  qualidade,
}: {
  qualidade: QualidadeDados | null | undefined
}) {
  if (!qualidade) return null
  const mockProd = qualidade.registros_mock_producao_ignorados || 0
  const mockExp = qualidade.registros_mock_expedicao_ignorados || 0
  const hasMockIgnored = mockProd > 0 || mockExp > 0
  const hasPartial = Boolean(qualidade.dados_parciais)
  const noEntry = !qualidade.tem_entrada_producao

  if (!hasMockIgnored && !hasPartial && !noEntry) return null

  return (
    <div
      className="rounded-xl px-3.5 py-2.5 flex items-start gap-2.5 text-xs"
      style={{
        background: hasMockIgnored || hasPartial ? 'rgba(245, 158, 11, 0.10)' : 'rgba(59, 130, 246, 0.10)',
        border: `1px solid ${
          hasMockIgnored || hasPartial ? 'rgba(245, 158, 11, 0.30)' : 'rgba(59, 130, 246, 0.28)'
        }`,
      }}
    >
      <span className="text-sm shrink-0 mt-0.5">ℹ️</span>
      <div className="space-y-0.5 min-w-0" style={{ color: 'var(--color-text-secondary)' }}>
        <p className="font-bold" style={{ color: 'var(--color-text-primary)' }}>
          Transparência & Qualidade dos Dados ({qualidade.data_referencia})
        </p>
        {hasMockIgnored && (
          <p className="leading-snug">
            <strong>{mockProd}</strong> registro(s) de produção e <strong>{mockExp}</strong> de expedição com origem{' '}
            <code className="font-mono">mock</code> foram isolados e não entram nos indicadores reais.
          </p>
        )}
        {noEntry && (
          <p className="leading-snug">
            Sem apontamentos reais de entrada em <code className="font-mono">producao_diaria</code> para este filtro — a eficiência oficial é exibida como <strong>Sem dados</strong>.
          </p>
        )}
        {!noEntry && hasPartial && (
          <p className="leading-snug">
            Dados parciais detectados para o período: confira os apontamentos de entrada e saída.
          </p>
        )}
      </div>
    </div>
  )
}

export function OperationalSkeleton({
  kpiCount = 4,
  label,
}: {
  kpiCount?: number
  label?: string
}) {
  const { dateDisplayLabel, selectedPlant } = useOperational()
  const clamped = Math.min(5, Math.max(2, kpiCount))
  const lgGridClass = GRID_COLS_MAP[clamped] || 'lg:grid-cols-4'

  return (
    <div className="space-y-4 animate-pulse" aria-live="polite" aria-busy="true">
      <div
        className="rounded-xl p-3.5 flex items-center gap-3"
        style={{
          background: 'rgba(0, 155, 152, 0.10)',
          border: '1px solid rgba(0, 155, 152, 0.30)',
        }}
      >
        <div
          className="w-4 h-4 rounded-full border-2 border-t-transparent animate-spin shrink-0"
          style={{ borderColor: 'var(--color-elis-teal)', borderTopColor: 'transparent' }}
        />
        <span className="text-xs font-semibold" style={{ color: 'var(--color-text-primary)' }}>
          {label || `Carregando dados de ${dateDisplayLabel} • ${selectedPlant.name}...`}
        </span>
      </div>

      <div className={`grid grid-cols-2 ${lgGridClass} gap-3`}>
        {Array.from({ length: kpiCount }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-xl p-4 space-y-2.5"
            style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
          >
            <div className="h-3 w-20 rounded" style={{ background: 'var(--color-surface-3)' }} />
            <div className="h-7 w-16 rounded" style={{ background: 'var(--color-surface-3)' }} />
            <div className="h-2.5 w-24 rounded" style={{ background: 'var(--color-surface-3)' }} />
          </div>
        ))}
      </div>

      <div
        className="rounded-2xl p-5 space-y-3"
        style={{ background: 'var(--color-surface-1)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="h-4 w-48 rounded" style={{ background: 'var(--color-surface-3)' }} />
        <div className="h-24 w-full rounded-xl" style={{ background: 'var(--color-surface-2)' }} />
        <div className="h-16 w-full rounded-xl" style={{ background: 'var(--color-surface-2)' }} />
      </div>
    </div>
  )
}
