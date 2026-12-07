import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '../i18n/LanguageContext'
import { LANGS } from '../i18n/translations'

interface Props {
  variant?: 'field' | 'compact'
}

/** Language picker (Português / English / Français). */
export default function LanguageSelect({ variant = 'field' }: Props) {
  const { lang, setLang, t } = useLanguage()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const current = LANGS.find(l => l.code === lang) ?? LANGS[0]

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  return (
    <div ref={ref} className={`lang-select lang-${variant}`}>
      <button
        type="button"
        className="lang-trigger"
        onClick={() => setOpen(o => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('login.language')}
        title={t('login.language')}
      >
        <svg className="lang-globe" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" />
        </svg>
        <span className="lang-label">
          {variant === 'compact' ? current.code.toUpperCase() : current.label}
        </span>
        <svg className={`lang-caret ${open ? 'open' : ''}`} viewBox="0 0 20 20" fill="currentColor">
          <path d="M5.5 7.5L10 12l4.5-4.5z" />
        </svg>
      </button>

      {open && (
        <ul className="lang-menu" role="listbox">
          {LANGS.map(l => (
            <li key={l.code}>
              <button
                type="button"
                role="option"
                aria-selected={l.code === lang}
                className={`lang-option ${l.code === lang ? 'selected' : ''}`}
                onClick={() => { setLang(l.code); setOpen(false) }}
              >
                <span className="lang-flag">{l.flag}</span>
                <span className="flex-1 text-left">{l.label}</span>
                {l.code === lang && <span className="lang-check">✓</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
