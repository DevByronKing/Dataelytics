import { useState, useEffect } from 'react'
import { apiFetch } from '../../lib/supabase'
import { useLocation } from 'react-router-dom'
import { Icons } from '../Icons'

const NPS_STORAGE_KEY = 'datalytics_nps_voted'

export default function NPSWidget() {
  const [showCard, setShowCard] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [showComment, setShowComment] = useState(false)
  const [comment, setComment] = useState('')
  const [thankYou, setThankYou] = useState(false)
  const [selectedEmoji, setSelectedEmoji] = useState<'happy' | 'neutral' | 'sad' | null>(null)
  const location = useLocation()

  useEffect(() => {
    const stored = localStorage.getItem(NPS_STORAGE_KEY)
    if (stored) setSubmitted(true)
  }, [])

  if (location.pathname === '/tv') return null
  if (submitted && !thankYou) return null

  const submit = async (emoji: 'happy' | 'neutral' | 'sad') => {
    const nota = emoji === 'happy' ? 10 : emoji === 'neutral' ? 7 : 4
    try {
      await apiFetch('/nps/', {
        method: 'POST',
        body: JSON.stringify({
          nota,
          emoji,
          comentario: comment || null,
          pagina: location.pathname.replace('/', '') || 'dashboard',
        }),
      })
    } catch (e) {
      console.error('NPS submit error:', e)
    }
    localStorage.setItem(NPS_STORAGE_KEY, 'true')
    setSubmitted(true)
    setThankYou(true)
    setTimeout(() => {
      setShowCard(false)
      setThankYou(false)
    }, 2200)
  }

  return (
    <div className="relative">
      {!submitted && !showCard && (
        <button
          onClick={() => setShowCard(true)}
          className="hdr-btn"
          title="Avaliar painel"
        >
          <Icons.Star className="w-4 h-4" />
        </button>
      )}

      {showCard && (
        <div
          className="fixed sm:absolute top-[72px] sm:top-full left-3 right-3 sm:left-auto sm:right-0 sm:mt-2 sm:w-72 rounded-2xl p-4 z-50"
          style={{
            background: 'var(--color-surface-1)',
            border: '1px solid var(--glass-border)',
            boxShadow: '0 20px 50px -12px rgba(16,42,90,0.35)',
            animation: 'var(--animate-in)',
          }}
        >
          {thankYou ? (
            <div className="text-center py-2">
              <p className="text-xs font-semibold" style={{ color: 'var(--color-status-ok)' }}>
                Feedback registrado. Obrigado!
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-bold" style={{ color: 'var(--color-text-primary)' }}>
                  Este painel ajudou hoje?
                </p>
                <button
                  onClick={() => setShowCard(false)}
                  className="text-xs transition-colors hover:text-red-500"
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  ✕
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 mb-2">
                {[
                  { value: 'happy' as const, label: 'Sim (9–10)', color: 'var(--color-status-ok)' },
                  { value: 'neutral' as const, label: 'Parcial (7–8)', color: 'var(--color-status-warning)' },
                  { value: 'sad' as const, label: 'Não (0–6)', color: 'var(--color-status-danger)' },
                ].map(item => (
                  <button
                    key={item.value}
                    onClick={() => {
                      setSelectedEmoji(item.value)
                      setShowComment(true)
                    }}
                    className="py-2 px-1.5 rounded-xl text-[11px] font-bold transition-all border"
                    style={{
                      background: selectedEmoji === item.value ? `${item.color}18` : 'var(--color-surface-2)',
                      borderColor: selectedEmoji === item.value ? item.color : 'var(--border-subtle)',
                      color: selectedEmoji === item.value ? item.color : 'var(--color-text-secondary)',
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {showComment && selectedEmoji && (
                <div className="space-y-2 mt-2" style={{ animation: 'var(--animate-in)' }}>
                  <input
                    type="text"
                    placeholder="Comentário rápido (opcional)"
                    value={comment}
                    onChange={e => setComment(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && submit(selectedEmoji)}
                    className="w-full px-3 py-1.5 rounded-lg text-xs outline-none"
                    style={{
                      background: 'var(--color-surface-2)',
                      color: 'var(--color-text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                    autoFocus
                  />
                  <button
                    onClick={() => submit(selectedEmoji)}
                    className="myelis-btn-primary w-full py-1.5 text-xs"
                  >
                    Enviar avaliação
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
