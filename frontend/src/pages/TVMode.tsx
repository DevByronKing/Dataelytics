import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useExpedicao, useProducao } from '../hooks/useData'
import ClientModal from '../components/ClientModal'
import DatePicker from '../components/DatePicker'
import { OperationalErrorAlert, OperationalSkeleton } from '../components/OperationalLoader'
import { useOperational } from '../contexts/OperationalContext'
import { formatCanonicalEfficiency } from '../lib/requestGuard'
import elisLogo from '../assets/elis-logo.png'

function playIndustrialChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime

    ;[587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + idx * 0.14)
      gain.gain.setValueAtTime(0.08, now + idx * 0.14)
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.25)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.14)
      osc.stop(now + idx * 0.14 + 0.26)
    })
  } catch {
    // Ignore audio context restrictions if not interacted
  }
}

export default function TVMode() {
  const navigate = useNavigate()
  const { selectedDate, setSelectedDate, selectedPlant, selectedPlantFilter } = useOperational()
  const { expedicoes, stats, loading: loadingExp, error: errorExp, refetch: refetchExp } = useExpedicao(selectedDate, selectedPlantFilter)
  const { resumo, loading: loadingProd, error: errorProd, refetch: refetchProd } = useProducao(selectedDate, selectedPlantFilter)
  const isTVLoading = loadingExp || loadingProd
  const tvError = errorExp || errorProd
  const [activePanel, setActivePanel] = useState<'expedicao' | 'producao'>('expedicao')
  const [autoRotate, setAutoRotate] = useState(true)
  const [soundEnabled, setSoundEnabled] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [countdown, setCountdown] = useState(15)
  const [time, setTime] = useState(new Date())
  const [isLight, setIsLight] = useState(() => localStorage.getItem('theme') === 'light')
  const [selectedClientForModal, setSelectedClientForModal] = useState<string | null>(null)
  const prevAtrasadosRef = useRef<number>(stats.atrasados)

  useEffect(() => {
    if (isLight) {
      document.documentElement.classList.add('light')
      localStorage.setItem('theme', 'light')
    } else {
      document.documentElement.classList.remove('light')
      localStorage.setItem('theme', 'dark')
    }
    document.body.style.background = 'var(--color-surface-0)'
  }, [isLight])

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  useEffect(() => {
    const t = setInterval(() => {
      setTime(new Date())
      if (autoRotate && !selectedClientForModal) {
        setCountdown(prev => {
          if (prev <= 1) {
            setActivePanel(p => (p === 'expedicao' ? 'producao' : 'expedicao'))
            return 15
          }
          return prev - 1
        })
      }
    }, 1000)
    return () => clearInterval(t)
  }, [autoRotate, selectedClientForModal])

  useEffect(() => {
    if (soundEnabled && stats.atrasados > prevAtrasadosRef.current) {
      playIndustrialChime()
    }
    prevAtrasadosRef.current = stats.atrasados
  }, [stats.atrasados, soundEnabled])

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {})
    } else {
      document.exitFullscreen?.().catch(() => {})
    }
  }

  const toggleSound = () => {
    const next = !soundEnabled
    setSoundEnabled(next)
    if (next) playIndustrialChime()
  }

  const hasEf = resumo.eficiencia_disponivel && resumo.eficiencia_pct !== null
  const efNum = hasEf ? (resumo.eficiencia_pct as number) : 0
  const efLabel = formatCanonicalEfficiency(resumo.eficiencia_pct, resumo.eficiencia_disponivel)
  const efColor = !hasEf ? 'var(--color-text-muted)' : efNum >= 94 ? 'var(--color-verde-sustentavel)' : 'var(--color-status-danger)'

  return (
    <div
      className="min-h-screen flex flex-col w-full overflow-x-hidden"
      style={{ background: 'var(--color-surface-0)', color: 'var(--color-text-primary)' }}
    >
      {/* Header */}
      <div
        className="px-3.5 sm:px-8 py-3.5 sm:py-5 flex flex-col xl:flex-row items-center justify-between gap-3.5 sm:gap-4 border-b shrink-0"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--color-surface-1)' }}
      >
        <div className="flex items-center justify-between w-full xl:w-auto gap-3">
          <div className="flex items-center gap-3 sm:gap-5 min-w-0">
            <div className="w-10 h-10 sm:w-14 sm:h-14 flex items-center justify-center shrink-0">
              <img
                src={elisLogo}
                alt="Elis Logo"
                className="w-full h-full object-contain drop-shadow-[0_0_15px_rgba(0,155,152,0.5)]"
              />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-2xl md:text-3xl font-extrabold tracking-tight m-0 truncate" style={{ color: 'var(--color-text-primary)' }}>
                Dataelytics Elis
              </h1>
              <p className="text-[10px] sm:text-sm mt-0.5 tracking-wide uppercase font-semibold truncate" style={{ color: 'var(--color-elis-teal)' }}>
                {selectedPlant.name} ({selectedPlant.uf}) • Chão de Fábrica Ao Vivo
              </p>
            </div>
          </div>

          <div className="flex xl:hidden items-center gap-2 shrink-0">
            <button
              onClick={() => setIsLight(!isLight)}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-transform shadow-sm"
              style={{
                background: 'var(--color-surface-2)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--color-text-primary)',
              }}
              title={isLight ? 'Ativar Modo Escuro' : 'Ativar Modo Claro'}
            >
              <span className="text-sm sm:text-base">{isLight ? '🌙' : '☀️'}</span>
            </button>
            <button
              onClick={() => navigate('/dashboard')}
              className="px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap"
              style={{
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: 'var(--color-status-danger)',
              }}
            >
              ✖ Sair
            </button>
          </div>
        </div>

        {/* Autonomous Controls & Live Clock */}
        <div className="flex flex-wrap items-center justify-center xl:justify-end gap-2 sm:gap-3.5 w-full xl:w-auto">
          {/* Auto-cycle button */}
          <button
            onClick={() => {
              setAutoRotate(!autoRotate)
              setCountdown(15)
            }}
            className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all whitespace-nowrap"
            style={{
              background: autoRotate ? 'rgba(0, 155, 152, 0.16)' : 'var(--color-surface-2)',
              color: autoRotate ? 'var(--color-elis-teal)' : 'var(--color-text-muted)',
              border: `1px solid ${autoRotate ? 'rgba(0,155,152,0.4)' : 'var(--border-subtle)'}`,
            }}
            title="Alternância automática de painéis a cada 15s"
          >
            <span>🔄</span>
            {autoRotate ? `Auto (${countdown}s)` : 'Auto Pausado'}
          </button>

          {/* Sound alert button */}
          <button
            onClick={toggleSound}
            className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all whitespace-nowrap"
            style={{
              background: soundEnabled ? 'rgba(16, 185, 129, 0.15)' : 'var(--color-surface-2)',
              color: soundEnabled ? 'var(--color-status-ok)' : 'var(--color-text-muted)',
              border: `1px solid ${soundEnabled ? 'rgba(16,185,129,0.4)' : 'var(--border-subtle)'}`,
            }}
            title="Alarme sonoro de atraso crítico"
          >
            <span>{soundEnabled ? '🔔' : '🔕'}</span>
            {soundEnabled ? 'Som Ativo' : 'Som Mudo'}
          </button>

          {/* Fullscreen button */}
          <button
            onClick={toggleFullscreen}
            className="px-3 py-2 rounded-xl text-xs font-bold hidden sm:flex items-center gap-1.5 transition-all whitespace-nowrap"
            style={{
              background: 'var(--color-surface-2)',
              color: 'var(--color-text-secondary)',
              border: '1px solid var(--border-subtle)',
            }}
            title="Alternar Tela Cheia"
          >
            <span>⛶</span>
            {isFullscreen ? 'Sair Tela Cheia' : 'Tela Cheia'}
          </button>

          <DatePicker value={selectedDate} onChange={setSelectedDate} placeholder="Hoje" />

          <div className="flex flex-col text-center md:text-right px-2">
            <span className="text-[11px] sm:text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
              {time.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })}
            </span>
            <div className="flex items-center justify-center md:justify-end gap-2 mt-0.5">
              <span
                className="w-2.5 h-2.5 rounded-full animate-pulse shrink-0"
                style={{ background: 'var(--color-status-ok)', boxShadow: '0 0 10px rgba(16,185,129,0.8)' }}
              />
              <span className="font-mono text-lg sm:text-3xl font-bold tracking-wider" style={{ color: 'var(--color-text-primary)' }}>
                {time.toLocaleTimeString('pt-BR')}
              </span>
            </div>
          </div>

          <div className="hidden xl:flex items-center gap-2.5 border-l pl-4" style={{ borderColor: 'var(--border-subtle)' }}>
            <button
              onClick={() => setIsLight(!isLight)}
              className="w-10 h-10 rounded-full flex items-center justify-center transition-transform hover:scale-110 shadow-sm"
              style={{
                background: 'var(--color-surface-2)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--color-text-primary)',
              }}
              title={isLight ? 'Ativar Modo Escuro' : 'Ativar Modo Claro'}
            >
              <span className="text-lg">{isLight ? '🌙' : '☀️'}</span>
            </button>
            <button
              onClick={() => navigate('/dashboard')}
              className="px-4 py-2.5 rounded-xl text-sm font-bold transition-all hover:scale-105"
              style={{
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: 'var(--color-status-danger)',
              }}
            >
              ✖ Painel
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 p-3 sm:p-6 lg:p-8 flex flex-col overflow-y-auto">
        <div className="grid grid-cols-2 sm:flex gap-2 sm:gap-4 mb-4 sm:mb-6 justify-center w-full max-w-md sm:max-w-none mx-auto">
          <button
            onClick={() => {
              setActivePanel('expedicao')
              setCountdown(15)
            }}
            className={`px-3 sm:px-8 py-2.5 sm:py-3 rounded-xl text-xs sm:text-base lg:text-lg font-bold uppercase tracking-wider transition-all cursor-pointer ${
              activePanel === 'expedicao' ? 'sm:scale-105' : 'opacity-60 hover:opacity-90'
            }`}
            style={{
              background: activePanel === 'expedicao' ? 'var(--color-elis-teal)' : 'var(--color-surface-3)',
              color: activePanel === 'expedicao' ? 'white' : 'var(--color-text-secondary)',
              boxShadow: activePanel === 'expedicao' ? '0 0 20px rgba(0,155,152,0.45)' : 'none',
              border: `1px solid ${activePanel === 'expedicao' ? 'var(--color-elis-teal)' : 'var(--border-subtle)'}`,
            }}
          >
            🚚 Farol Expedição
          </button>
          <button
            onClick={() => {
              setActivePanel('producao')
              setCountdown(15)
            }}
            className={`px-3 sm:px-8 py-2.5 sm:py-3 rounded-xl text-xs sm:text-base lg:text-lg font-bold uppercase tracking-wider transition-all cursor-pointer ${
              activePanel === 'producao' ? 'sm:scale-105' : 'opacity-60 hover:opacity-90'
            }`}
            style={{
              background: activePanel === 'producao' ? 'var(--color-elis-teal)' : 'var(--color-surface-3)',
              color: activePanel === 'producao' ? 'white' : 'var(--color-text-secondary)',
              boxShadow: activePanel === 'producao' ? '0 0 20px rgba(0,155,152,0.45)' : 'none',
              border: `1px solid ${activePanel === 'producao' ? 'var(--color-elis-teal)' : 'var(--border-subtle)'}`,
            }}
          >
            🏭 Eficiência Planta
          </button>
        </div>

        <OperationalErrorAlert
          error={tvError}
          contextLabel="o Modo TV"
          onRetry={() => {
            refetchExp()
            refetchProd()
          }}
        />

        {isTVLoading ? (
          <OperationalSkeleton kpiCount={5} />
        ) : activePanel === 'expedicao' && (() => {
          const sortedExp = [...expedicoes]
            .sort((a, b) => {
              const statusWeight: Record<string, number> = {
                atrasado: 1,
                proximo: 2,
                no_prazo: 3,
                concluido: 4,
                pendente: 5,
              }
              const weightA = statusWeight[a.status] || 99
              const weightB = statusWeight[b.status] || 99
              if (weightA !== weightB) return weightA - weightB
              return (a.horario_planejado || '').localeCompare(b.horario_planejado || '')
            })
            .slice(0, 10)

          return (
            <div className="flex-1 flex flex-col" style={{ animation: 'var(--animate-zoom-in)' }}>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-4 lg:gap-6 mb-4 sm:mb-6">
                <TVKpi label="TOTAL" value={stats.total} color="var(--color-text-primary)" />
                <TVKpi label="CONCLUÍDOS" value={stats.concluidos} color="var(--color-status-ok)" />
                <TVKpi label="NO PRAZO" value={stats.no_prazo} color="var(--color-elis-teal)" />
                <TVKpi label="PRÓXIMOS" value={stats.proximos} color="var(--color-status-warning)" />
                <TVKpi label="ATRASADOS" value={stats.atrasados} color="var(--color-status-danger)" className="col-span-2 sm:col-span-1" />
              </div>

              <div
                className="flex-1 rounded-xl sm:rounded-2xl overflow-hidden shadow-2xl flex flex-col"
                style={{ background: 'var(--color-surface-1)', border: '1px solid var(--border-subtle)' }}
              >
                {expedicoes.length === 0 ? (
                  <div className="flex items-center justify-center p-8 sm:p-12">
                    <p className="text-base sm:text-2xl text-center" style={{ color: 'var(--color-text-muted)' }}>
                      📋 Nenhuma expedição programada para esta data
                    </p>
                  </div>
                ) : (
                  <>
                    {/* MOBILE DEPARTURE CARDS (< 768px) */}
                    <div className="md:hidden divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                      {sortedExp.map(exp => {
                        const isLate = exp.status === 'atrasado'
                        const isWarning = exp.status === 'proximo'
                        const isDone = exp.status === 'concluido'
                        const badgeClr = isDone
                          ? 'var(--color-status-ok)'
                          : isLate
                          ? 'var(--color-status-danger)'
                          : isWarning
                          ? 'var(--color-status-warning)'
                          : 'var(--color-status-info)'
                        const badgeText = isDone ? '✓ Expedido' : isLate ? '! Atrasado' : isWarning ? '⚠ Próximo' : '⧗ No Prazo'

                        return (
                          <div
                            key={exp.id}
                            className="p-3.5 space-y-2"
                            style={{
                              background: isLate ? 'rgba(239,68,68,0.08)' : 'transparent',
                              borderLeft: isLate ? '4px solid var(--color-status-danger)' : '4px solid transparent',
                            }}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <button
                                onClick={() => setSelectedClientForModal(exp.cliente)}
                                className="font-extrabold text-sm text-left hover:underline leading-snug"
                                style={{ color: 'var(--color-text-primary)' }}
                              >
                                {exp.cliente}
                              </button>
                              <span
                                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0 ${isLate || isWarning ? 'animate-pulse' : ''}`}
                                style={{ background: 'var(--color-surface-2)', color: badgeClr, border: `1px solid ${badgeClr}` }}
                              >
                                {badgeText}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 p-2 rounded-xl text-center" style={{ background: 'var(--color-surface-2)' }}>
                              <div>
                                <span className="text-[10px] uppercase block" style={{ color: 'var(--color-text-muted)' }}>Volume</span>
                                <strong className="font-mono text-xs">{exp.peso_previsto_kg?.toLocaleString('pt-BR')} kg</strong>
                              </div>
                              <div>
                                <span className="text-[10px] uppercase block" style={{ color: 'var(--color-text-muted)' }}>Previsto</span>
                                <strong className="font-mono text-sm" style={{ color: isLate ? 'var(--color-status-danger)' : 'var(--color-text-primary)' }}>
                                  {exp.horario_planejado?.slice(0, 5)}
                                </strong>
                              </div>
                              <div>
                                <span className="text-[10px] uppercase block" style={{ color: 'var(--color-text-muted)' }}>Realizado</span>
                                <strong className="font-mono text-sm" style={{ color: isDone ? 'var(--color-status-ok)' : 'var(--color-text-muted)' }}>
                                  {exp.horario_real ? exp.horario_real.slice(0, 5) : '--:--'}
                                </strong>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>

                    {/* WIDESCREEN 12-COLUMN DEPARTURE BOARD (>= 768px) */}
                    <div className="hidden md:block overflow-x-auto w-full">
                      <div className="min-w-[650px]">
                        <div
                          className="grid grid-cols-12 gap-4 p-4 lg:p-5 border-b text-xs sm:text-base font-bold uppercase tracking-wider"
                          style={{ borderColor: 'var(--border-subtle)', color: 'var(--color-text-muted)' }}
                        >
                          <div className="col-span-1 text-center">Status</div>
                          <div className="col-span-5">Cliente</div>
                          <div className="col-span-2 text-center">Volume</div>
                          <div className="col-span-2 text-center">Previsto</div>
                          <div className="col-span-2 text-center">Realizado</div>
                        </div>
                        <div className="divide-y divide-white/5">
                          {sortedExp.map((exp, i) => {
                            const isLate = exp.status === 'atrasado'
                            const isWarning = exp.status === 'proximo'
                            const isDone = exp.status === 'concluido'

                            return (
                              <div
                                key={exp.id}
                                className="grid grid-cols-12 gap-4 p-4 lg:p-5 items-center transition-colors"
                                style={{
                                  borderColor: 'var(--border-subtle)',
                                  background: isLate
                                    ? 'rgba(239,68,68,0.08)'
                                    : i % 2 === 0
                                    ? 'var(--color-surface-2)'
                                    : 'transparent',
                                  borderLeft: isLate ? '4px solid var(--color-status-danger)' : '4px solid transparent',
                                }}
                              >
                                <div className="col-span-1 flex justify-center">
                                  {isDone ? (
                                    <div
                                      className="w-9 h-9 lg:w-10 lg:h-10 rounded-full flex items-center justify-center text-lg lg:text-xl font-bold"
                                      style={{
                                        background: 'rgba(16,185,129,0.15)',
                                        border: '2px solid var(--color-status-ok)',
                                        color: 'var(--color-status-ok)',
                                      }}
                                    >
                                      ✓
                                    </div>
                                  ) : isLate ? (
                                    <div
                                      className="w-9 h-9 lg:w-10 lg:h-10 rounded-full flex items-center justify-center text-lg lg:text-xl font-bold animate-pulse"
                                      style={{
                                        background: 'rgba(239,68,68,0.15)',
                                        border: '2px solid var(--color-status-danger)',
                                        color: 'var(--color-status-danger)',
                                      }}
                                    >
                                      !
                                    </div>
                                  ) : isWarning ? (
                                    <div
                                      className="w-9 h-9 lg:w-10 lg:h-10 rounded-full flex items-center justify-center text-lg lg:text-xl font-bold animate-pulse"
                                      style={{
                                        background: 'rgba(245,158,11,0.15)',
                                        border: '2px solid var(--color-status-warning)',
                                        color: 'var(--color-status-warning)',
                                      }}
                                    >
                                      ⚠
                                    </div>
                                  ) : (
                                    <div
                                      className="w-9 h-9 lg:w-10 lg:h-10 rounded-full flex items-center justify-center text-lg lg:text-xl font-bold"
                                      style={{
                                        background: 'rgba(59,130,246,0.15)',
                                        border: '2px solid var(--color-status-info)',
                                        color: 'var(--color-status-info)',
                                      }}
                                    >
                                      ⧗
                                    </div>
                                  )}
                                </div>
                                <div
                                  className="col-span-5 text-lg lg:text-2xl font-extrabold truncate"
                                  style={{ color: 'var(--color-text-primary)' }}
                                >
                                  <button
                                    onClick={() => setSelectedClientForModal(exp.cliente)}
                                    className="hover:underline transition-all text-left truncate w-full"
                                    title="Ver ficha do cliente"
                                  >
                                    {exp.cliente}
                                  </button>
                                </div>
                                <div
                                  className="col-span-2 text-center text-base lg:text-2xl font-mono font-bold"
                                  style={{ color: 'var(--color-text-secondary)' }}
                                >
                                  {exp.peso_previsto_kg?.toLocaleString('pt-BR')}kg
                                </div>
                                <div
                                  className="col-span-2 text-center text-xl lg:text-3xl font-mono font-bold"
                                  style={{ color: isLate ? 'var(--color-status-danger)' : 'var(--color-text-primary)' }}
                                >
                                  {exp.horario_planejado?.slice(0, 5)}
                                </div>
                                <div
                                  className="col-span-2 text-center text-xl lg:text-3xl font-mono font-bold"
                                  style={{ color: isDone ? 'var(--color-status-ok)' : 'var(--color-text-muted)' }}
                                >
                                  {exp.horario_real ? exp.horario_real.slice(0, 5) : '--:--'}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )
        })()}

        {/* PRODUÇÃO Panel */}
        {!isTVLoading && activePanel === 'producao' && (
          <div className="flex-1 flex flex-col justify-center max-w-7xl mx-auto w-full" style={{ animation: 'var(--animate-zoom-in)' }}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-6 lg:gap-10 mb-6 sm:mb-12">
              <TVKpi label="VOLUME DE ENTRADA" value={`${(resumo.entrada_total / 1000).toFixed(1)}t`} color="var(--color-status-info)" />
              <TVKpi label="VOLUME DE SAÍDA" value={`${(resumo.saida_total / 1000).toFixed(1)}t`} color="var(--color-elis-teal)" />
              <TVKpi label="EFICIÊNCIA OFICIAL" value={efLabel} color={efColor} />
            </div>

            <div
              className="p-4 sm:p-8 lg:p-10 rounded-xl sm:rounded-2xl"
              style={{
                background: 'var(--color-surface-1)',
                border: '1px solid var(--border-subtle)',
                boxShadow: 'var(--glass-shadow)',
              }}
            >
              <h2
                className="text-sm sm:text-xl lg:text-2xl font-bold mb-10 sm:mb-14 text-center uppercase tracking-wider"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                Rendimento Operacional ({selectedPlant.name})
              </h2>

              <div className="relative mb-5 sm:mb-10">
                <div
                  className="overflow-visible relative h-12 sm:h-[60px]"
                  style={{
                    borderRadius: '30px',
                    background: 'var(--color-surface-3)',
                    border: '2px solid var(--border-subtle)',
                  }}
                >
                  {hasEf && (
                    <div
                      className="h-full flex items-center justify-end px-3.5 sm:px-8 transition-all duration-1000 ease-in-out"
                      style={{
                        width: `${Math.min(100, Math.max(12, efNum))}%`,
                        background: `linear-gradient(90deg, ${
                          efNum >= 94 ? 'var(--color-verde-sustentavel-dark)' : 'var(--color-status-danger)'
                        }, ${efNum >= 94 ? 'var(--color-verde-sustentavel)' : '#f87171'})`,
                        boxShadow: `0 0 30px ${efNum >= 94 ? 'rgba(16,185,129,0.5)' : 'rgba(239,68,68,0.5)'}`,
                        borderRadius: '30px',
                      }}
                    >
                      <span className="text-white text-lg sm:text-3xl lg:text-4xl font-extrabold drop-shadow-lg font-mono">
                        {efLabel}
                      </span>
                    </div>
                  )}

                  <div className="absolute top-0 bottom-0 flex flex-col justify-center" style={{ left: '94%', zIndex: 10 }}>
                    <div className="h-[140%] w-[3px] absolute -top-[20%] shadow-[0_0_15px_rgba(250,204,21,0.8)]" style={{ background: '#FBBF24' }} />
                    <span
                      className="absolute -top-8 sm:-top-12 right-0 sm:right-auto sm:-ml-12 font-bold px-2.5 py-0.5 sm:px-4 sm:py-1.5 rounded-full text-[10px] sm:text-sm tracking-wider border whitespace-nowrap"
                      style={{
                        background: 'rgba(251, 191, 36, 0.14)',
                        color: '#FBBF24',
                        borderColor: 'rgba(251, 191, 36, 0.45)',
                      }}
                    >
                      META (94%)
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 mt-4 px-1 sm:px-6 text-xs sm:text-xl font-mono font-bold" style={{ color: 'var(--color-text-muted)' }}>
                <div className="flex justify-between w-full sm:w-auto sm:contents">
                  <span>0%</span>
                  <span className="sm:order-3">100%</span>
                </div>
                <span className="text-[11px] sm:text-base font-normal text-center sm:order-2">
                  Fonte canônica: Saída real ÷ Entrada real (sem registros mock)
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {selectedClientForModal && (
        <ClientModal
          clienteNome={selectedClientForModal}
          onClose={() => setSelectedClientForModal(null)}
        />
      )}
    </div>
  )
}

function TVKpi({ label, value, color, className = '' }: { label: string; value: string | number; color: string; className?: string }) {
  return (
    <div
      className={`text-center p-3 sm:p-5 lg:p-6 rounded-xl sm:rounded-2xl ${className}`}
      style={{ background: 'var(--color-surface-1)', border: '1px solid var(--border-subtle)' }}
    >
      <p
        className="text-[10px] sm:text-xs lg:text-sm font-bold mb-1 sm:mb-3 uppercase tracking-wider"
        style={{ color: 'var(--color-text-muted)' }}
      >
        {label}
      </p>
      <p className="font-mono font-extrabold text-2xl sm:text-4xl lg:text-6xl drop-shadow-md truncate" style={{ color }}>
        {value}
      </p>
    </div>
  )
}
