import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { DICTS, LANGS, type Lang, type TKey } from './translations'

interface LanguageContextType {
  lang: Lang
  locale: string
  setLang: (l: Lang) => void
  t: (key: TKey) => string
}

const STORAGE_KEY = 'app_lang'

function detectInitialLang(): Lang {
  const saved = localStorage.getItem(STORAGE_KEY) as Lang | null
  if (saved && saved in DICTS) return saved
  const nav = (navigator.language || 'pt').slice(0, 2).toLowerCase()
  if (nav === 'en' || nav === 'fr') return nav
  return 'pt'
}

const LanguageContext = createContext<LanguageContextType>({
  lang: 'pt',
  locale: 'pt-BR',
  setLang: () => {},
  t: (k) => k,
})

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectInitialLang)

  const setLang = useCallback((l: Lang) => {
    setLangState(l)
    localStorage.setItem(STORAGE_KEY, l)
  }, [])

  const locale = LANGS.find(l => l.code === lang)?.locale ?? 'pt-BR'

  const t = useCallback((key: TKey) => DICTS[lang][key] ?? DICTS.pt[key] ?? key, [lang])

  useEffect(() => {
    document.documentElement.lang = locale
    document.title = DICTS[lang]['app.docTitle']
  }, [locale, lang])

  const value = useMemo(() => ({ lang, locale, setLang, t }), [lang, locale, setLang, t])

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}

export function useLanguage() {
  return useContext(LanguageContext)
}
