import { getTodayBRTISO, useOperational } from '../contexts/OperationalContext'
import { useLanguage } from '../i18n/LanguageContext'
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
}: {
  loading?: boolean
  refreshing?: boolean
  moduleName?: string
}) {
  const { isCustomDate, resetToToday, selectedPlant, selectedDate } = useOperational()
  const { locale, t } = useLanguage()

  if (!loading && !isCustomDate) return null

  const activeDate = selectedDate || getTodayBRTISO()
  const dateLabel = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date(`${activeDate}T12:00:00`))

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
      aria-live="polite"
      aria-busy={loading || refreshing}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {loading ? (
          <span
            className="w-3.5 h-3.5 rounded-full border-2 border-t-transparent animate-spin shrink-0"
            style={{ borderColor: 'var(--color-elis-teal)', borderTopColor: 'transparent' }}
          />
        ) : (
          <span className="text-sm shrink-0">📅</span>
        )}
        <span className="font-medium leading-snug" style={{ color: 'var(--color-text-primary)' }}>
          {loading ? t('sync.loading') : (
            <>
              {t('sync.activeDate')}: <strong>{dateLabel}</strong> ({selectedPlant.name})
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
          {t('sync.resetToday')}
        </button>
      )}
    </div>
  )
}

export function OperationalErrorAlert({
  error,
  onRetry,
}: {
  error: string | null | undefined
  onRetry?: () => void
  contextLabel?: string
}) {
  const { t } = useLanguage()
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
            {t('error.operationalLoad')}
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
          {t('error.retry')}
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
  const { t, locale } = useLanguage()
  if (!qualidade) return null
  const mockProd = qualidade.registros_mock_producao_ignorados || 0
  const mockExp = qualidade.registros_mock_expedicao_ignorados || 0
  const simulatedProd = qualidade.registros_simulados_producao || 0
  const simulatedExp = qualidade.registros_simulados_expedicao || 0
  const hasSimulatedData = Boolean(qualidade.dados_simulados_api || simulatedProd || simulatedExp)
  const demoMode = Boolean(qualidade.modo_demonstracao)
  const hasMockIgnored = mockProd > 0 || mockExp > 0
  const hasPartial = Boolean(qualidade.dados_parciais)
  const noEntry = !qualidade.tem_entrada_producao
  const referenceDate = new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${qualidade.data_referencia.slice(0, 10)}T12:00:00Z`))

  if (!demoMode && !hasSimulatedData && !hasMockIgnored && !hasPartial && !noEntry) return null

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
          {demoMode || hasSimulatedData ? t('quality.demoMode') : t('quality.title')} ({referenceDate})
        </p>
        {demoMode && (
          <p className="leading-snug font-semibold">
            {t('quality.syntheticDisclosure')}
          </p>
        )}
        {hasSimulatedData && (
          <p className="leading-snug font-semibold">
            {simulatedProd + simulatedExp} {t('quality.syntheticApi')}{' '}
            {qualidade.include_mock ? t('quality.included') : t('quality.excluded')} {t('quality.ofIndicators')}; {t('quality.notReal')}
          </p>
        )}
        {hasMockIgnored && (
          <p className="leading-snug">
            <strong>{mockProd}</strong> {t('quality.mockRecords')} <strong>{mockExp}</strong> {t('quality.mockExpeditions')}{' '}
            <code className="font-mono">mock</code> {t('quality.isolated')}
          </p>
        )}
        {noEntry && (
          <p className="leading-snug">
            {t('quality.noInput')} <code className="font-mono">producao_diaria</code> {t('quality.efficiencyUnavailable')} <strong>{t('quality.noData')}</strong>.
          </p>
        )}
        {!noEntry && hasPartial && (
          <p className="leading-snug">
            {t('quality.partial')}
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
  const { t } = useLanguage()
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
          {label || `${t('sync.loading')} ${dateDisplayLabel} • ${selectedPlant.name}`}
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
