import { Outlet, NavLink, Link, useLocation, useNavigate } from 'react-router-dom'
import { useState, useEffect, useRef } from 'react'
import NPSWidget from '../nps/NPSWidget'
import PlantSelect from '../PlantSelect'
import { useAuth, canAccess } from '../../contexts/AuthContext'
import { useOperational } from '../../contexts/OperationalContext'
import { useAlertas } from '../../hooks/useData'
import elisLogo from '../../assets/elis-logo.png'

const navItems = [
  { path: '/',                label: 'Início',                 shortLabel: 'Início',    icon: '🏠' },
  { path: '/dashboard',       label: 'Dashboard Executivo',    shortLabel: 'Painel',    icon: '📊' },
  { path: '/expedicao',       label: 'Farol da Expedição',     shortLabel: 'Expedição', icon: '🚚' },
  { path: '/producao',        label: 'Eficiência Produção',    shortLabel: 'Produção',  icon: '🏭' },
  { path: '/rastreabilidade', label: 'Rastreabilidade RFID',   shortLabel: 'RFID',      icon: '📡' },
  { path: '/logistica',       label: 'Controle Logístico',     shortLabel: 'Logística', icon: '🚛' },
  { path: '/estoque',         label: 'Gestão de Estoque',      shortLabel: 'Estoque',   icon: '📦' },
  { path: '/historico',       label: 'Histórico & Ranking',    shortLabel: 'Histórico', icon: '📈' },
  { path: '/iot',             label: 'Eficiência (Máquinas)',  shortLabel: 'Máquinas',  icon: '⚙️' },
  { path: '/nps',             label: 'Satisfação (NPS)',       shortLabel: 'NPS',       icon: '⭐' },
  { path: '/usuarios',        label: 'Governança & Acessos',   shortLabel: 'Acessos',   icon: '🔐' },
  { path: '/motorista',       label: 'App Motorista (Campo)',  shortLabel: 'Motorista', icon: '📱' },
  { path: '/tv',              label: 'Modo TV Fábrica',        shortLabel: 'Modo TV',   icon: '📺' },
]

const MOBILE_CORE_PATHS = ['/dashboard', '/expedicao', '/producao', '/rastreabilidade', '/logistica']

export default function Layout() {
  const location = useLocation()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [alertsOpen, setAlertsOpen] = useState(false)
  const alertsRef = useRef<HTMLDivElement>(null)
  const { user, logout } = useAuth()
  const { selectedPlant, dateDisplayLabel, isCustomDate, resetToToday } = useOperational()
  const { alertas, marcarLido, marcarTodosLidos } = useAlertas()

  const visibleNavItems = navItems.filter(item =>
    item.path === '/motorista' ? true : user ? canAccess(user.perfil, item.path) : false
  )

  const mobileBottomTabs = (() => {
    const allowedCore = navItems.filter(
      item =>
        MOBILE_CORE_PATHS.includes(item.path) &&
        (user ? canAccess(user.perfil, item.path) : false)
    )
    if (allowedCore.length >= 3) return allowedCore.slice(0, 5)
    return visibleNavItems.filter(i => i.path !== '/tv').slice(0, 4)
  })()

  const canUseAI = user?.perfil === 'gestor' || user?.perfil === 'expedidor'

  const [isLight, setIsLight] = useState(() => localStorage.getItem('theme') === 'light')

  useEffect(() => {
    if (isLight) {
      document.documentElement.classList.add('light')
      localStorage.setItem('theme', 'light')
    } else {
      document.documentElement.classList.remove('light')
      localStorage.setItem('theme', 'dark')
    }
  }, [isLight])

  useEffect(() => {
    setMobileMenuOpen(false)
    setAlertsOpen(false)
  }, [location.pathname])

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (alertsRef.current && !alertsRef.current.contains(e.target as Node)) {
        setAlertsOpen(false)
      }
    }
    if (alertsOpen) {
      document.addEventListener('mousedown', handleOutside)
      return () => document.removeEventListener('mousedown', handleOutside)
    }
  }, [alertsOpen])

  const activeNav = navItems.find(n => n.path === location.pathname)

  return (
    <div className="flex min-h-screen relative w-full overflow-x-hidden" style={{ background: 'var(--color-surface-0)' }}>
      {/* Mobile Backdrop Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-40 lg:hidden transition-opacity duration-300"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`sidebar fixed top-0 left-0 h-screen h-[100dvh] z-[60] flex flex-col transition-all duration-300 border-r border-white/5 ${
          mobileMenuOpen
            ? 'translate-x-0 w-72 max-w-[85vw] shadow-2xl'
            : '-translate-x-full lg:translate-x-0'
        } ${collapsed ? 'lg:w-16' : 'lg:w-60'}`}
        style={{ background: 'var(--color-surface-1)' }}
      >
        <div className="flex items-center justify-between px-4 py-4 border-b border-white/5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 flex items-center justify-center shrink-0">
              <img src={elisLogo} alt="Elis Logo" className="w-full h-full object-contain" />
            </div>
            {(!collapsed || mobileMenuOpen) && (
              <div className="min-w-0">
                <h1 className="text-sm font-bold tracking-tight truncate" style={{ color: 'var(--color-text-primary)' }}>
                  Datalytics Elis
                </h1>
                <p className="text-[10px] font-semibold truncate" style={{ color: 'var(--color-elis-teal)' }}>
                  {selectedPlant.name} ({selectedPlant.uf}) • CNN
                </p>
              </div>
            )}
          </div>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-2 rounded-lg text-sm transition-colors hover:bg-white/10"
            style={{ color: 'var(--color-text-muted)' }}
            aria-label="Fechar menu"
          >
            ✕
          </button>
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto">
          {visibleNavItems.map(item => {
            if (item.path === '/tv' || item.path === '/motorista') {
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className="sidebar-link"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <span className="text-base drop-shadow-md shrink-0">{item.icon}</span>
                  {(!collapsed || mobileMenuOpen) && <span className="truncate">{item.label}</span>}
                </Link>
              )
            }
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/'}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
              >
                <span className="text-base drop-shadow-md shrink-0">{item.icon}</span>
                {(!collapsed || mobileMenuOpen) && <span className="truncate">{item.label}</span>}
              </NavLink>
            )
          })}
        </nav>

        {/* User Info + Logout */}
        {user && (
          <div className="p-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            {!collapsed || mobileMenuOpen ? (
              <div className="flex items-center gap-3">
                <div
                  className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                  style={{
                    background:
                      user.perfil === 'gestor'
                        ? '#009B98'
                        : user.perfil === 'expedidor'
                        ? '#3B82F6'
                        : '#6B7280',
                  }}
                >
                  {user.nome.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold truncate" style={{ color: 'var(--color-text-primary)' }}>
                    {user.nome}
                  </p>
                  <p
                    className="text-[10px] uppercase tracking-wider font-semibold"
                    style={{ color: user.perfil === 'gestor' ? '#009B98' : '#64748B' }}
                  >
                    {user.perfil}
                  </p>
                </div>
                <button
                  onClick={() => {
                    logout()
                    navigate('/login')
                  }}
                  className="text-xs px-2 py-1 rounded hover:bg-red-500/10 transition-colors shrink-0"
                  style={{ color: 'var(--color-status-danger)' }}
                  title="Sair do sistema"
                >
                  ⮌
                </button>
              </div>
            ) : (
              <button
                onClick={() => {
                  logout()
                  navigate('/login')
                }}
                className="w-full flex items-center justify-center py-2 rounded hover:bg-red-500/10 transition-colors"
                style={{ color: 'var(--color-status-danger)' }}
                title="Sair"
              >
                ⮌
              </button>
            )}
          </div>
        )}

        <div className="p-3 border-t hidden lg:block" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
            <span className="realtime-dot" />
            {!collapsed && <span>Sincronização BRT Ativa</span>}
          </div>
        </div>

        <button
          onClick={() => setCollapsed(!collapsed)}
          className="hidden lg:block p-2.5 border-t text-xs font-medium transition-colors text-center w-full"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--color-text-muted)' }}
        >
          {collapsed ? '→' : '← Recolher'}
        </button>
      </aside>

      {/* Main content */}
      <main
        className={`main-content flex-1 transition-all duration-300 min-w-0 w-full flex flex-col ${
          collapsed ? 'lg:ml-16' : 'lg:ml-60'
        } ml-0`}
      >
        <header
          className="sticky top-0 z-30 px-3 sm:px-6 py-2.5 sm:py-3.5 flex items-center justify-between border-b shrink-0 gap-2"
          style={{
            background: 'var(--glass-bg-start)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            borderColor: 'var(--glass-border)',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center transition-colors shadow-sm shrink-0"
              style={{
                background: 'var(--color-surface-2)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--color-text-primary)',
              }}
              aria-label="Abrir Menu de Navegação"
            >
              <span className="text-base">☰</span>
            </button>

            <div className="min-w-0">
              <p className="text-sm sm:text-lg font-bold tracking-tight truncate m-0" style={{ color: 'var(--color-text-primary)' }}>
                {activeNav?.shortLabel && typeof window !== 'undefined' && window.innerWidth < 420
                  ? activeNav.shortLabel
                  : activeNav?.label || 'Dashboard'}
              </p>
              <div className="flex items-center gap-1.5 text-[10px] sm:text-xs truncate" style={{ color: 'var(--color-text-muted)' }}>
                <span className="truncate">
                  {selectedPlant.name}/{selectedPlant.uf} • {dateDisplayLabel}
                </span>
                {isCustomDate && (
                  <button
                    type="button"
                    onClick={resetToToday}
                    className="underline font-semibold shrink-0"
                    style={{ color: 'var(--color-elis-teal)' }}
                  >
                    (Hoje)
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Seletor das 15 Unidades da Regional CNN */}
            <PlantSelect compact />

            {/* Central de Alertas (Sino Auditável) */}
            <div className="relative" ref={alertsRef}>
              <button
                onClick={() => setAlertsOpen(!alertsOpen)}
                className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center transition-transform hover:scale-105 shadow-sm"
                style={{
                  background: 'var(--color-surface-2)',
                  border: '1px solid var(--border-subtle)',
                }}
                title="Central de Alertas Operacionais"
                aria-label="Central de Alertas Operacionais"
              >
                <span className="text-sm">🔔</span>
                {alertas.length > 0 && (
                  <span
                    className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-mono font-extrabold text-white flex items-center justify-center"
                    style={{ background: 'var(--color-status-danger)' }}
                  >
                    {alertas.length > 9 ? '9+' : alertas.length}
                  </span>
                )}
              </button>

              {alertsOpen && (
                <div
                  className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-96 rounded-2xl shadow-2xl overflow-hidden z-50"
                  style={{
                    background: 'var(--color-surface-1)',
                    border: '1px solid var(--glass-border)',
                    animation: 'var(--animate-in)',
                  }}
                >
                  <div
                    className="px-4 py-3 flex items-center justify-between border-b"
                    style={{ borderColor: 'var(--border-subtle)', background: 'var(--color-surface-2)' }}
                  >
                    <div>
                      <p className="text-xs font-bold" style={{ color: 'var(--color-text-primary)' }}>
                        🔔 Central de Alertas ({alertas.length})
                      </p>
                      <p className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
                        Eventos automáticos de SLA, Motorista, COALA e IA
                      </p>
                    </div>
                    {alertas.length > 0 && (
                      <button
                        onClick={() => marcarTodosLidos()}
                        className="text-[10px] font-bold px-2 py-1 rounded-md transition-colors"
                        style={{
                          background: 'rgba(0, 155, 152, 0.12)',
                          color: 'var(--color-elis-teal)',
                        }}
                      >
                        Limpar todos
                      </button>
                    )}
                  </div>

                  <div className="max-h-80 overflow-y-auto divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                    {alertas.length === 0 ? (
                      <div className="p-6 text-center text-xs" style={{ color: 'var(--color-text-muted)' }}>
                        ✅ Nenhum alerta pendente de leitura no momento.
                      </div>
                    ) : (
                      alertas.map(al => {
                        const isCrit = al.tipo === 'atrasado' || al.tipo === 'nao_expedido'
                        const accent = isCrit
                          ? 'var(--color-status-danger)'
                          : al.tipo === 'proximo_limite'
                          ? 'var(--color-status-warning)'
                          : 'var(--color-status-ok)'
                        return (
                          <div
                            key={al.id}
                            className="p-3.5 flex items-start justify-between gap-2.5 transition-colors hover:bg-white/5"
                            style={{ borderLeft: `3px solid ${accent}` }}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-xs leading-snug" style={{ color: 'var(--color-text-primary)' }}>
                                {al.mensagem}
                              </p>
                              <p className="text-[10px] font-mono mt-1" style={{ color: 'var(--color-text-muted)' }}>
                                {new Date(al.created_at).toLocaleTimeString('pt-BR', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </p>
                            </div>
                            <button
                              onClick={() => marcarLido(al.id)}
                              className="text-[10px] px-2 py-1 rounded font-semibold shrink-0"
                              style={{
                                background: 'var(--color-surface-3)',
                                color: 'var(--color-text-secondary)',
                              }}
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

            {/* Theme Toggle Button */}
            <button
              onClick={() => setIsLight(!isLight)}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center transition-transform hover:scale-105 shadow-sm"
              style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
              title={isLight ? 'Ativar Modo Escuro' : 'Ativar Modo Claro'}
            >
              <span className="text-sm">{isLight ? '🌙' : '☀️'}</span>
            </button>

            {/* AI Assistant Button */}
            {canUseAI && (
              <button
                onClick={() => window.dispatchEvent(new CustomEvent('open-ai'))}
                className="flex items-center justify-center gap-1.5 w-8 h-8 sm:w-auto sm:h-9 sm:px-3 rounded-lg font-bold text-xs text-white shadow-md transition-transform hover:scale-105 shrink-0"
                style={{
                  background: 'var(--color-elis-teal-dark)',
                  boxShadow: '0 4px 12px rgba(0, 155, 152, 0.30)',
                }}
                title="Copiloto IA 360°"
              >
                <span>✨</span>
                <span className="hidden sm:inline">IA Copilot</span>
              </button>
            )}

            <div className="hidden sm:block">
              <NPSWidget />
            </div>

            <div
              className="hidden xl:block text-xs font-mono font-medium px-3 py-1.5 rounded-lg"
              style={{
                background: 'var(--color-surface-2)',
                color: 'var(--color-text-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <Clock />
            </div>
          </div>
        </header>

        <div
          className="p-3 sm:p-5 md:p-7 pb-24 lg:pb-8 flex-1 w-full max-w-full overflow-x-hidden page-transition-enter"
          key={location.pathname}
        >
          <Outlet />
        </div>
      </main>

      {/* Native-Style Fixed Mobile Bottom Navigation (< 1024px) */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t px-1.5 py-1 flex items-center justify-around"
        style={{
          background: 'var(--color-surface-1)',
          borderColor: 'var(--glass-border)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          paddingBottom: 'max(4px, env(safe-area-inset-bottom))',
        }}
        aria-label="Navegação rápida mobile"
      >
        {mobileBottomTabs.map(tab => {
          const isActive = location.pathname === tab.path
          return (
            <NavLink
              key={tab.path}
              to={tab.path}
              className="flex-1 flex flex-col items-center justify-center py-1.5 px-1 rounded-xl no-underline transition-all min-w-0"
              style={{
                background: isActive ? 'rgba(0, 155, 152, 0.14)' : 'transparent',
                color: isActive ? 'var(--color-elis-teal)' : 'var(--color-text-muted)',
              }}
            >
              <span className="text-base leading-none">{tab.icon}</span>
              <span className="text-[10px] font-bold mt-1 truncate max-w-full">
                {tab.shortLabel}
              </span>
            </NavLink>
          )
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center py-1.5 px-2 rounded-xl transition-all shrink-0"
          style={{ color: 'var(--color-text-muted)' }}
        >
          <span className="text-base leading-none">☰</span>
          <span className="text-[10px] font-bold mt-1">Mais</span>
        </button>
      </nav>
    </div>
  )
}

function Clock() {
  const [time, setTime] = useState(new Date())
  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  return <span>{time.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
}
