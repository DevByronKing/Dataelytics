import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useState, useEffect } from 'react'
import NPSWidget from '../nps/NPSWidget'
import { useAuth, canAccess } from '../../contexts/AuthContext'
import { useLanguage } from '../../i18n/LanguageContext'
import type { TKey } from '../../i18n/translations'
import LanguageSelect from '../LanguageSelect'
import PlantSelect from '../PlantSelect'
import elisLogo from '../../assets/elis-logo.png'

const navItems = [
  { path: '/',                icon: '🏠' },
  { path: '/dashboard',       icon: '📊' },
  { path: '/expedicao',       icon: '🚚' },
  { path: '/producao',        icon: '🏭' },
  { path: '/historico',       icon: '📈' },
  { path: '/estoque',         icon: '📦' },
  { path: '/rastreabilidade', icon: '📡' },
  { path: '/logistica',       icon: '🚛' },
  { path: '/iot',             icon: '⚙️' },
  { path: '/nps',             icon: '⭐' },
  { path: '/usuarios',        icon: '🔐' },
  { path: '/tv',              icon: '📺' },
]

export default function Layout() {
  const location = useLocation()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [search, setSearch] = useState('')
  const { user, logout } = useAuth()
  const { t, locale } = useLanguage()

  const label = (path: string) => t(`nav.${path}` as TKey)

  // Filter nav items based on user role + search
  const visibleNavItems = navItems
    .filter(item => (user ? canAccess(user.perfil, item.path) : false))
    .filter(item => !search || label(item.path).toLowerCase().includes(search.toLowerCase()))

  // Theme — light is the new default (MyElis identity)
  const [isLight, setIsLight] = useState(() => localStorage.getItem('theme') !== 'dark')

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
      {/* Mobile Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40 lg:hidden transition-opacity duration-300"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ═══════════ Sidebar ═══════════ */}
      <aside
        className={`sidebar fixed top-0 left-0 h-[100dvh] z-50 flex flex-col transition-all duration-300 ${
          mobileMenuOpen ? 'translate-x-0 w-72 max-w-[85vw] shadow-2xl' : '-translate-x-full lg:translate-x-0'
        } ${collapsed ? 'lg:w-[76px]' : 'lg:w-64'} ${collapsed && !mobileMenuOpen ? 'is-collapsed' : ''}`}
      >
        {/* Logo */}
        <div className="flex items-center justify-between px-4 h-[68px] border-b sb-divider shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shrink-0 shadow-lg">
              <img src={elisLogo} alt="Elis" className="w-7 h-7 object-contain" />
            </div>
            {expanded && (
              <div className="min-w-0 leading-none">
                <p className="text-[10px] font-bold tracking-[.3em] sb-sub">ELIS</p>
                <h1 className="text-xl font-extrabold italic tracking-tight sb-title">Datalytics</h1>
              </div>
            )}
          </div>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-2 rounded-lg text-sm transition-colors hover:bg-white/10 text-white"
            aria-label={t('layout.closeMenu')}
          >
            ✕
          </button>
        </div>

        {/* Search + Mobile Plant Selector */}
        {expanded && (
          <div className="px-3 pt-3 space-y-2.5">
            <div className="md:hidden">
              <PlantSelect fullWidth />
            </div>
            <label className="sb-search">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder={t('layout.search')} />
            </label>
          </div>
        )}

        {/* Navigation */}
        <nav className="flex-1 p-3 space-y-1 mt-1 overflow-y-auto">
          {visibleNavItems.map(item => {
            const content = (
              <>
                <span className="sb-icon">{item.icon}</span>
                {expanded && <span className="truncate">{label(item.path)}</span>}
              </>
            )
            if (item.path === '/tv') {
              return (
                <a key={item.path} href={item.path} className="sidebar-link" title={label(item.path)}>
                  {content}
                </a>
              )
            }
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/'}
                title={label(item.path)}
                className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
              >
                {content}
              </NavLink>
            )
          })}
        </nav>

        {/* User + logout */}
        {user && (
          <div className="p-3 border-t sb-divider">
            {expanded ? (
              <div className="flex items-center gap-3 p-2 rounded-xl" style={{ background: 'rgba(255,255,255,.10)' }}>
                <div className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shrink-0 bg-white" style={{ color: 'var(--brand-navy)' }}>
                  {user.nome.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold truncate text-white">{user.nome}</p>
                  <p className="text-[10px] uppercase tracking-wider sb-muted">{t(`layout.role.${user.perfil}` as TKey)}</p>
                </div>
                <button
                  onClick={doLogout}
                  className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/15 transition-colors shrink-0 text-white"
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

        {/* Realtime + collapse */}
        <div className="hidden lg:flex items-center justify-between px-4 py-3 border-t sb-divider text-xs font-medium sb-muted">
          <span className="flex items-center gap-2">
            <span className="realtime-dot" />
            {!collapsed && t('layout.realtime')}
          </span>
          <button onClick={() => setCollapsed(!collapsed)} className="px-2 py-1 rounded-md hover:bg-white/15 text-white" title={t('layout.collapse')}>
            {collapsed ? '»' : '«'}
          </button>
        </div>
      </aside>

      {/* ═══════════ Main ═══════════ */}
      <main className={`main-content flex-1 transition-all duration-300 min-w-0 w-full flex flex-col ${collapsed ? 'lg:ml-[76px]' : 'lg:ml-64'} ml-0`}>
        <header className="app-header sticky top-0 z-30 px-2.5 sm:px-6 h-16 sm:h-[68px] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button onClick={() => setMobileMenuOpen(true)} className="lg:hidden hdr-btn shrink-0" aria-label={t('layout.openMenu')}>
              ☰
            </button>
            <div className="min-w-0">
              <h2 className="hdr-title text-sm sm:text-xl font-bold tracking-tight truncate">
                {navItems.some(n => n.path === location.pathname) ? label(location.pathname) : 'Dashboard'}
              </h2>
              <p className="hdr-sub text-[11px] sm:text-xs mt-0.5 hidden md:block truncate capitalize">
                {new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div className="hidden md:block">
              <PlantSelect />
            </div>

            <LanguageSelect variant="compact" />

            <button onClick={() => setIsLight(!isLight)} className="hdr-btn" title={isLight ? t('layout.darkMode') : t('layout.lightMode')}>
              <span className="text-sm">{isLight ? '🌙' : '☀️'}</span>
            </button>

            <NPSWidget />

            <button onClick={() => window.dispatchEvent(new CustomEvent('open-ai'))} className="hdr-copilot">
              ✨ <span className="hidden sm:inline">{t('layout.copilot')}</span>
            </button>

            <div className="hidden xl:block hdr-clock">
              <Clock locale={locale} />
            </div>
          </div>
        </header>

        <div className="p-3 sm:p-5 md:p-8 flex-1 w-full max-w-full overflow-x-hidden page-transition-enter" key={location.pathname}>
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
