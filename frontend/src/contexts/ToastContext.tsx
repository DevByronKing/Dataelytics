import React, { createContext, useCallback, useContext, useState } from 'react'

type ToastVariant = 'success' | 'error' | 'warning' | 'info'

interface ToastItem {
  id: string
  variant: ToastVariant
  title: string
  description?: string
}

interface ConfirmOptions {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}

interface ToastContextType {
  success: (title: string, description?: string) => void
  error: (title: string, description?: string) => void
  warning: (title: string, description?: string) => void
  info: (title: string, description?: string) => void
  confirm: (options: ConfirmOptions) => Promise<boolean>
}

const ToastContext = createContext<ToastContextType>({
  success: () => {},
  error: () => {},
  warning: () => {},
  info: () => {},
  confirm: async () => false,
})

export function useToast() {
  return useContext(ToastContext)
}

const VARIANT_STYLE: Record<ToastVariant, { icon: string; accent: string; bg: string }> = {
  success: { icon: '✅', accent: 'var(--color-status-ok)', bg: 'rgba(16, 185, 129, 0.12)' },
  error: { icon: '🚨', accent: 'var(--color-status-danger)', bg: 'rgba(239, 68, 68, 0.12)' },
  warning: { icon: '⚠️', accent: 'var(--color-status-warning)', bg: 'rgba(245, 158, 11, 0.12)' },
  info: { icon: '✨', accent: 'var(--color-elis-teal)', bg: 'rgba(0, 155, 152, 0.12)' },
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [confirmState, setConfirmState] = useState<{
    options: ConfirmOptions
    resolve: (val: boolean) => void
  } | null>(null)

  const push = useCallback((variant: ToastVariant, title: string, description?: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setToasts(prev => [...prev.slice(-3), { id, variant, title, description }])
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id))
    }, 4500)
  }, [])

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>(resolve => {
      setConfirmState({ options, resolve })
    })
  }, [])

  const closeConfirm = (result: boolean) => {
    if (confirmState) {
      confirmState.resolve(result)
      setConfirmState(null)
    }
  }

  return (
    <ToastContext.Provider
      value={{
        success: (t, d) => push('success', t, d),
        error: (t, d) => push('error', t, d),
        warning: (t, d) => push('warning', t, d),
        info: (t, d) => push('info', t, d),
        confirm,
      }}
    >
      {children}

      {/* Toast Stack */}
      <div className="fixed inset-x-3 top-3 sm:left-auto sm:right-4 sm:top-4 z-[200] flex flex-col gap-2.5 sm:w-96 max-w-full pointer-events-none">
        {toasts.map(t => {
          const cfg = VARIANT_STYLE[t.variant]
          return (
            <div
              key={t.id}
              className="pointer-events-auto rounded-xl p-3.5 shadow-2xl backdrop-blur-md flex items-start gap-3 transition-all"
              style={{
                background: 'var(--color-surface-1)',
                border: `1px solid ${cfg.accent}`,
                borderLeft: `4px solid ${cfg.accent}`,
                animation: 'var(--animate-in)',
              }}
            >
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0"
                style={{ background: cfg.bg }}
              >
                {cfg.icon}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold leading-snug" style={{ color: 'var(--color-text-primary)' }}>
                  {t.title}
                </p>
                {t.description && (
                  <p className="text-[11px] mt-0.5 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                    {t.description}
                  </p>
                )}
              </div>
              <button
                onClick={() => setToasts(prev => prev.filter(x => x.id !== t.id))}
                className="text-xs opacity-60 hover:opacity-100 px-1"
                style={{ color: 'var(--color-text-muted)' }}
                aria-label="Fechar notificação"
              >
                ✕
              </button>
            </div>
          )
        })}
      </div>

      {/* Enterprise Confirmation Dialog */}
      {confirmState && (
        <div
          className="kpi-modal-overlay"
          style={{ zIndex: 210 }}
          onClick={() => closeConfirm(false)}
        >
          <div
            className="kpi-modal-container"
            style={{ maxWidth: '420px' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="kpi-modal-header">
              <h3>
                <span>{confirmState.options.danger ? '⚠️' : '🔐'}</span>
                {confirmState.options.title}
              </h3>
              <button className="modal-close-btn" onClick={() => closeConfirm(false)}>
                ✕
              </button>
            </div>
            <div className="kpi-modal-body">
              <p className="text-sm leading-relaxed mb-6" style={{ color: 'var(--color-text-secondary)' }}>
                {confirmState.options.message}
              </p>
              <div className="flex justify-end gap-2.5">
                <button
                  onClick={() => closeConfirm(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                  style={{
                    background: 'var(--color-surface-3)',
                    color: 'var(--color-text-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {confirmState.options.cancelLabel || 'Cancelar'}
                </button>
                <button
                  onClick={() => closeConfirm(true)}
                  className="px-4 py-2 rounded-lg text-xs font-bold text-white transition-transform hover:scale-105"
                  style={{
                    background: confirmState.options.danger
                      ? 'var(--color-status-danger)'
                      : 'var(--color-elis-teal)',
                  }}
                >
                  {confirmState.options.confirmLabel || 'Confirmar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  )
}
