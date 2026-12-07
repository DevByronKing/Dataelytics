import { useNavigate } from 'react-router-dom'
import { useAuth, canAccess } from '../contexts/AuthContext'
import { useLanguage } from '../i18n/LanguageContext'
import type { TKey } from '../i18n/translations'

const QUICK = [
  { path: '/dashboard', icon: '📊' },
  { path: '/expedicao', icon: '🚚' },
  { path: '/producao', icon: '🏭' },
  { path: '/historico', icon: '📈' },
  { path: '/rastreabilidade', icon: '📡' },
  { path: '/iot', icon: '⚙️' },
]

export default function Home() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { t } = useLanguage()

  const pillars: { icon: string; title: TKey; desc: TKey }[] = [
    { icon: '👁️', title: 'home.p1.title', desc: 'home.p1.desc' },
    { icon: '⚡', title: 'home.p2.title', desc: 'home.p2.desc' },
    { icon: '🤖', title: 'home.p3.title', desc: 'home.p3.desc' },
  ]

  const quick = QUICK.filter(q => canAccess(user?.perfil, q.path))

  return (
    <div className="w-full max-w-6xl mx-auto space-y-8" style={{ animation: 'var(--animate-zoom-in)' }}>
      {/* Hero */}
      <section className="home-hero">
        <div className="relative z-10 max-w-3xl">
          <p className="text-sm font-medium opacity-80 mb-2">
            {t('home.hello')}{user?.nome ? `, ${user.nome.split(' ')[0]}` : ''} 👋
          </p>
          <h1 className="text-3xl md:text-5xl font-light tracking-tight mb-2">{t('home.welcome')}</h1>
          <p className="text-sm md:text-base opacity-90 mb-8">{t('home.welcomeSub')}</p>

          <p className="text-lg md:text-2xl font-semibold leading-snug mb-8">
            {t('home.headline1')}<br />
            <span className="text-cyan-100">{t('home.headline2')}</span>
          </p>

          <div className="flex flex-col sm:flex-row flex-wrap gap-3">
            <button
              onClick={() => navigate('/dashboard')}
              className="w-full sm:w-auto justify-center px-6 py-3 rounded-xl font-bold bg-white transition-all hover:scale-105 shadow-lg flex items-center gap-2"
              style={{ color: 'var(--brand-navy)' }}
            >
              {t('home.ctaPanel')}
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
            </button>
            <a
              href="/tv"
              className="w-full sm:w-auto justify-center px-6 py-3 rounded-xl font-bold text-white transition-all hover:bg-white/25 flex items-center gap-2 no-underline"
              style={{ background: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.35)' }}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
              {t('home.ctaTV')}
            </a>
          </div>
        </div>
      </section>

      {/* 3 pillars */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {pillars.map(p => (
          <div key={p.title} className="home-card">
            <div className="home-card-icon">{p.icon}</div>
            <h3 className="text-xl font-bold mb-2" style={{ color: 'var(--color-text-primary)' }}>{t(p.title)}</h3>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>{t(p.desc)}</p>
          </div>
        ))}
      </section>

      {/* Quick access */}
      {quick.length > 0 && (
        <section>
          <h4 className="text-xs font-bold uppercase tracking-widest mb-3" style={{ color: 'var(--color-text-muted)' }}>{t('home.quick')}</h4>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {quick.map(q => (
              <button key={q.path} onClick={() => navigate(q.path)} className="home-quick">
                <span className="text-xl">{q.icon}</span>
                <span className="truncate">{t(`nav.${q.path}` as TKey)}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
