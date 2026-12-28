/**
 * Race-condition guard and canonical KPI formatting utilities.
 * Extracted as pure JS/TS module so Node's built-in test runner can verify behavior directly.
 */

export interface RequestToken {
  id: number
  signal: AbortSignal
  isLatest: () => boolean
}

export interface RequestGuard {
  next: () => RequestToken
  abort: () => void
}

export function createRequestGuard(): RequestGuard {
  let latestId = 0
  let currentController: AbortController | null = null

  return {
    next(): RequestToken {
      if (currentController) {
        currentController.abort()
      }
      const id = ++latestId
      const controller = new AbortController()
      currentController = controller
      return {
        id,
        signal: controller.signal,
        isLatest: () => id === latestId && !controller.signal.aborted,
      }
    },
    abort(): void {
      latestId++
      if (currentController) {
        currentController.abort()
        currentController = null
      }
    },
  }
}

export function formatCanonicalEfficiency(
  efPct: number | null | undefined,
  disponivel?: boolean
): string {
  if (disponivel === false || efPct === null || efPct === undefined || Number.isNaN(efPct)) {
    return 'Sem dados'
  }
  return `${Number(efPct).toFixed(1)}%`
}

export function buildOperationalQuery(params: {
  targetDate?: string
  planta?: string
  dateKey?: string
}): string {
  const qs = new URLSearchParams()
  const key = params.dateKey || 'target_date'
  if (params.targetDate) qs.set(key, params.targetDate)
  if (params.planta) qs.set('planta', params.planta)
  const str = qs.toString()
  return str ? `?${str}` : ''
}
