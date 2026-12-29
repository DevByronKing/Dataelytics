import React, { useState, useEffect, useRef } from 'react'
import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom'
import NPSWidget from '../nps/NPSWidget'
import { useAuth, canAccess } from '../../contexts/AuthContext'
import { useLanguage } from '../../i18n/LanguageContext'
import { useOperational, getTodayBRTISO } from '../../contexts/OperationalContext'
import type { TKey } from '../../i18n/translations'
import LanguageSelect from '../LanguageSelect'
import PlantSelect from '../PlantSelect'
import { Icons } from '../Icons'
import { useAlertas } from '../../hooks/useData'
import { useOmnichannel } from '../NotificationPreviewModal'
import elisLogo from '../../assets/elis-logo.png'

const NAV_GROUPS: { group: Record<'pt' | 'en' | 'fr', string>; items: { path: string; Icon: React.FC<{ className?: string }> }[] }[] = [
  {
    group: { pt: 'Operação', en: 'Operations', fr: 'Opérations' },
    items: [
      { path: '/',          Icon: Icons.Home },
      { path: '/dashboard', Icon: Icons.Dashboard },
      { path: '/expedicao', Icon: Icons.Truck },
      { path: '/producao',  Icon: Icons.Factory },
      { path: '/tv',        Icon: Icons.Tv },
    ],
  },
  {
    group: { pt: 'Gestão & 4.0', en: 'Analytics & 4.0', fr: 'Gestion & 4.0' },
    items: [
      { path: '/historico',       Icon: Icons.Trend },
      { path: '/estoque',         Icon: Icons.Box },
      { path: '/rastreabilidade', Icon: Icons.Radio },
      { path: '/logistica',       Icon: Icons.Route },
      { path: '/iot',             Icon: Icons.Cpu },
    ],
  },
  {
    group: { pt: 'Governança', en: 'Governance', fr: 'Gouvernance' },
    items: [
      { path: '/nps',      Icon: Icons.Star },
      { path: '/usuarios', Icon: Icons.Users },
    ],
  },
]

const ALL_PATHS = NAV_GROUPS.flatMap(g => g.items.map(i => i.path))

export default function Layout() {
  const location = useLocation()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [alertCenterOpen, setAlertCenterOpen] = useState(false)
  const alertPopoverRef = useRef<HTMLDivElement>(null)
  const [search, setSearch] = useState('')
  const { user, logout } = useAuth()
  const { t, locale, lang } = useLanguage()
  const { selectedDate, setSelectedDate, isCustomDate, resetToToday, selectedPlant } = useOperational()
  const { alertas, marcarLido, marcarTodosLidos } = useAlertas()
  const { openComposer } = useOmnichannel()
  const effectiveDateValue = selectedDate || getTodayBRTISO()
  const todayBtnLabel = { pt: 'Hoje', en: 'Today', fr: "Auj." }[lang]

  const label = (path: string) => t(`nav.${path}` as TKey)

  const [isLight, setIsLight] = useState(() => localStorage.getItem('theme') !== 'dark')

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (alertPopoverRef.current && !alertPopoverRef.current.contains(e.target as Node)) {
        setAlertCenterOpen(false)
      }
    }
    if (alertCenterOpen) {
      document.addEventListener('mousedown', onOutside)
      return () => document.removeEventListener('mousedown', onOutside)
    }
  }, [alertCenterOpen])

  useEffect(() => {
    document.documentElement.classList.toggle('light', isLight)
    localStorage.setItem('theme', isLight ? 'light' : 'dark')
  }, [isLight])

  useEffect(() => {
    setMobileMenuOpen(false)
  }, [location.pathname])

  const expanded = !collapsed || mobileMenuOpen
  const doLogout = () => { logout(); navigate('/login') }

  return (
    <div className="flex min-h-screen relative w-full overflow-x-hidden" style={{ background: 'var(--color-surface-0)' }}>
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm z-40 lg:hidden transition-opacity duration-300"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ═══════════ Sidebar ═══════════ */}
      <aside
        className={`sidebar fixed top-0 left-0 h-[100dvh] z-50 flex flex-col transition-all duration-300 ${
          mobileMenuOpen ? 'translate-x-0 w-72 max-w-[85vw] shadow-2xl' : '-translate-x-full lg:translate-x-0'
        } ${collapsed ? 'lg:w-[74px]' : 'lg:w-64'} ${collapsed && !mobileMenuOpen ? 'is-collapsed' : ''}`}
      >
        {/* Brand */}
        <div className="flex items-center justify-between px-4 h-16 border-b sb-divider shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white flex items-center justify-center shrink-0 shadow-md">
              <img src={elisLogo} alt="Elis" className="w-6 h-6 object-contain" />
            </div>
            {expanded && (
              <div className="min-w-0 leading-none">
                <p className="text-[9px] font-bold tracking-[.24em] sb-sub">REGIONAL CNN</p>
                <h1 className="text-lg font-extrabold italic tracking-tight sb-title">Elis Sync</h1>
              </div>
            )}
          </div>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-sm transition-colors hover:bg-white/10 text-white"
            aria-label={t('layout.closeMenu')}
          >
            ✕
          </button>
        </div>

        {/* Search + Mobile Plant */}
        {expanded && (
          <div className="px-3 pt-3 space-y-2">
            <div className="md:hidden space-y-2">
              <PlantSelect fullWidth />
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={effectiveDateValue}
                  onChange={e => e.target.value && setSelectedDate(e.target.value)}
                  className="flex-1 h-9 px-2.5 rounded-xl text-xs font-semibold text-white outline-none [color-scheme:dark]"
                  style={{ background: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.26)' }}
                  aria-label="Data operacional"
                />
                {isCustomDate && (
                  <button
                    type="button"
                    onClick={resetToToday}
                    className="h-9 px-2.5 rounded-xl text-[11px] font-bold text-white shrink-0"
                    style={{ background: 'rgba(255,255,255,.18)', border: '1px solid rgba(255,255,255,.3)' }}
                  >
                    {todayBtnLabel}
                  </button>
                )}
              </div>
            </div>
            <label className="sb-search">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder={t('layout.search')} />
            </label>
          </div>
        )}

        {/* Grouped Navigation */}
        <nav className="flex-1 px-2.5 py-2 space-y-1.5 overflow-y-auto">
          {NAV_GROUPS.map(grp => {
            const visible = grp.items
              .filter(item => (user ? canAccess(user.perfil, item.path) : false))
              .filter(item => !search || label(item.path).toLowerCase().includes(search.toLowerCase()))
            if (visible.length === 0) return null

            return (
              <div key={grp.group.pt} className="space-y-0.5">
                {expanded && (
                  <p className="px-3 pt-1 pb-1 text-[10px] font-bold uppercase tracking-[.14em] text-white/55">
                    {grp.group[lang]}
                  </p>
                )}
                {visible.map(({ path, Icon }) => {
                  const content = (
                    <>
                      <span className="sb-icon"><Icon className="w-4 h-4" /></span>
                      {expanded && <span className="truncate">{label(path)}</span>}
                    </>
                  )
                  return (
                    <NavLink
                      key={path}
                      to={path}
                      end={path === '/'}
                      title={label(path)}
                      className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                    >
                      {content}
                    </NavLink>
                  )
                })}
              </div>
            )
          })}
        </nav>

        {/* User + Logout */}
        {user && (
          <div className="p-2.5 border-t sb-divider">
            {expanded ? (
              <div className="flex items-center gap-2.5 p-2 rounded-xl" style={{ background: 'rgba(255,255,255,.10)' }}>
                <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 bg-white" style={{ color: 'var(--brand-navy)' }}>
                  {user.nome.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold truncate text-white">{user.nome}</p>
                  <p className="text-[10px] uppercase tracking-wider sb-muted">{t(`layout.role.${user.perfil}` as TKey)}</p>
                </div>
                <button
                  onClick={doLogout}
                  className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-white/15 transition-colors shrink-0 text-white"
                  title={t('layout.logout')}
                >
                  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2}><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l-5-5 5-5M5 12h11" /></svg>
                </button>
              </div>
            ) : (
              <button onClick={doLogout} className="w-full flex items-center justify-center py-2 rounded-lg hover:bg-white/15 transition-colors text-white" title={t('layout.logout')}>
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2}><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l-5-5 5-5M5 12h11" /></svg>
              </button>
            )}
          </div>
        )}

        {/* Realtime + Collapse */}
        <div className="hidden lg:flex items-center justify-between px-4 py-2.5 border-t sb-divider text-[11px] font-medium sb-muted">
          <span className="flex items-center gap-2">
            <span className="realtime-dot" />
            {!collapsed && t('layout.realtime')}
          </span>
          <button onClick={() => setCollapsed(!collapsed)} className="px-2 py-0.5 rounded-md hover:bg-white/15 text-white" title={t('layout.collapse')}>
            {collapsed ? '»' : '«'}
          </button>
        </div>
      </aside>

      {/* ═══════════ Main ═══════════ */}
      <main className={`main-content flex-1 transition-all duration-300 min-w-0 w-full flex flex-col ${collapsed ? 'lg:ml-[74px]' : 'lg:ml-64'} ml-0`}>
        <header className="app-header sticky top-0 z-30 px-3 sm:px-6 h-16 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button onClick={() => setMobileMenuOpen(true)} className="lg:hidden hdr-btn shrink-0" aria-label={t('layout.openMenu')}>
              ☰
            </button>
            <div className="min-w-0">
              <h2 className="hdr-title text-sm sm:text-lg font-bold tracking-tight truncate">
                {ALL_PATHS.includes(location.pathname) ? label(location.pathname) : 'Dashboard'}
              </h2>
              <p className="hdr-sub text-[11px] hidden md:block truncate capitalize">
                {new Date(`${effectiveDateValue}T12:00:00`).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-1.5">
              <PlantSelect />
              <input
                type="date"
                value={effectiveDateValue}
                onChange={e => e.target.value && setSelectedDate(e.target.value)}
                className="h-9 px-2.5 rounded-full text-xs font-semibold text-white outline-none [color-scheme:dark] cursor-pointer"
                style={{ background: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.26)' }}
                aria-label="Data operacional"
              />
              {isCustomDate && (
                <button
                  type="button"
                  onClick={resetToToday}
                  className="h-9 px-2.5 rounded-full text-[11px] font-bold text-white transition-colors hover:bg-white/25"
                  style={{ background: 'rgba(255,255,255,.18)', border: '1px solid rgba(255,255,255,.3)' }}
                >
                  {todayBtnLabel}
                </button>
              )}
            </div>

            <LanguageSelect variant="compact" />

            {/* 🔔 Central Executiva de Alertas & Notificação à Gestão */}
            <div className="relative" ref={alertPopoverRef}>
              <button
                type="button"
                onClick={() => setAlertCenterOpen(v => !v)}
                className="hdr-btn relative"
                title={t('notif.centerTitle')}
                aria-label={t('notif.centerTitle')}
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5m6 0a3 3 0 1 1-6 0" />
                </svg>
                {alertas.length > 0 && (
                  <span
                    className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full text-[9px] font-extrabold flex items-center justify-center text-white shadow"
                    style={{ background: 'var(--color-status-danger)' }}
                  >
                    {alertas.length > 9 ? '9+' : alertas.length}
                  </span>
                )}
              </button>

              {alertCenterOpen && (
                <div
                  className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-96 rounded-2xl shadow-2xl overflow-hidden z-[90]"
                  style={{
                    background: 'var(--color-surface-1)',
                    border: '1px solid rgba(0, 155, 152, 0.30)',
                    boxShadow: '0 20px 60px rgba(0,0,0,0.45)',
                  }}
                >
                  <div
                    className="px-4 py-3 flex items-center justify-between gap-2 border-b"
                    style={{ background: 'var(--color-surface-2)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span>🔔</span>
                      <strong className="text-xs font-bold truncate" style={{ color: 'var(--color-text-primary)' }}>
                        {t('notif.centerTitle')} ({alertas.length})
                      </strong>
                    </div>
                    {alertas.length > 0 && (
                      <button
                        type="button"
                        onClick={() => marcarTodosLidos()}
                        className="text-[11px] font-semibold hover:underline shrink-0"
                        style={{ color: 'var(--color-elis-teal)' }}
                      >
                        {t('notif.markAllRead')}
                      </button>
                    )}
                  </div>

                  <div className="p-3 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setAlertCenterOpen(false)
                        openComposer({
                          plantaNome: `${selectedPlant.name} (${selectedPlant.uf})`,
                          dataRef: effectiveDateValue,
                        })
                      }}
                      className="w-full py-2.5 px-3 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-2 shadow-md transition-transform hover:scale-[1.01]"
                      style={{ background: 'linear-gradient(135deg, #009B98, #059669)' }}
                    >
                      <span>📣</span> {t('notif.notifyMgmtBtn')} (WhatsApp • Teams • E-mail)
                    </button>
                  </div>

                  <div className="max-h-72 overflow-y-auto divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                    {alertas.length === 0 ? (
                      <div className="py-8 px-4 text-center text-xs" style={{ color: 'var(--color-text-muted)' }}>
                        ✅ {t('notif.noUnread')}
                      </div>
                    ) : (
                      alertas.map(al => {
                        const icon =
                          al.tipo === 'atrasado'
                            ? '🔴'
                            : al.tipo === 'proximo_limite'
                            ? '🟡'
                            : al.tipo === 'nao_expedido'
                            ? '⏰'
                            : '🟢'
                        const timeTxt = al.created_at
                          ? new Date(al.created_at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
                          : ''
                        return (
                          <div key={al.id} className="px-3.5 py-2.5 flex items-start justify-between gap-2.5 hover:bg-white/5">
                            <div className="flex items-start gap-2 min-w-0">
                              <span className="text-xs mt-0.5 shrink-0">{icon}</span>
                              <div className="min-w-0">
                                <p className="text-xs leading-snug break-words m-0" style={{ color: 'var(--color-text-primary)' }}>
                                  {al.mensagem}
                                </p>
                                {timeTxt && (
                                  <span className="text-[10px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
                                    {timeTxt}
                                  </span>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => marcarLido(al.id)}
                              className="w-6 h-6 rounded-md flex items-center justify-center text-[11px] shrink-0 hover:bg-white/10"
                              style={{ color: 'var(--color-text-muted)' }}
                              title="Marcar como lido"
                            >
                              ✓
                            </button>
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            <button onClick={() => setIsLight(!isLight)} className="hdr-btn" title={isLight ? t('layout.darkMode') : t('layout.lightMode')}>
              {isLight ? <Icons.Moon className="w-4 h-4" /> : <Icons.Sun className="w-4 h-4" />}
            </button>

            <NPSWidget />

            <button onClick={() => window.dispatchEvent(new CustomEvent('open-ai'))} className="hdr-copilot">
              <Icons.Sparkles className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('layout.copilot')}</span>
            </button>

            <div className="hidden xl:block hdr-clock">
              <Clock locale={locale} />
            </div>
          </div>
        </header>

        <div className="p-3 sm:p-5 md:p-6 flex-1 w-full max-w-[1600px] mx-auto overflow-x-hidden page-transition-enter" key={location.pathname}>
          <Outlet />
        </div>
      </main>
    </div>
  )
}

function Clock({ locale }: { locale: string }) {
  const [time, setTime] = useState(new Date())
  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return <span>{time.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
}
