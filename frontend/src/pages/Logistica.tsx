import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import DemoModal from '../components/DemoModal'
import GanttTimeline from '../components/GanttTimeline'

export default function Logistica() {
  const [fleet, setFleet] = useState([
    { id: 'FROTA-01', driver: 'Carlos Silva', status: 'em_rota', progress: 65, dest: 'Hospital São Lucas', kmPercorrido: 42, eta: '14:30' },
    { id: 'FROTA-02', driver: 'João Marcos', status: 'em_rota', progress: 85, dest: "Rede D'Or São Luiz", kmPercorrido: 115, eta: '14:45' },
    { id: 'FROTA-03', driver: 'André Lima', status: 'carregando', progress: 0, dest: 'Indústria Química Apex', kmPercorrido: 0, eta: '16:00' },
    { id: 'FROTA-04', driver: 'Roberto Dias', status: 'atrasado', progress: 40, dest: 'Hotel Ibis Paulista', kmPercorrido: 18, eta: '15:20 (+25m)' },
    { id: 'FROTA-05', driver: 'Marcos Paulo', status: 'manutencao', progress: 0, dest: 'Oficina Regional', kmPercorrido: 0, eta: '—' },
  ])
  const [activeModal, setActiveModal] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<'list' | 'gantt'>('list')
  const [statusFiltro, setStatusFiltro] = useState<string>('todos')

  useEffect(() => {
    const interval = setInterval(() => {
      setFleet(prev =>
        prev.map(f => {
          if (f.status === 'em_rota' || f.status === 'atrasado') {
            return {
              ...f,
              progress: Math.min(99, f.progress + Math.random() * 1.6),
              kmPercorrido: +(f.kmPercorrido + Math.random() * 0.4).toFixed(1),
            }
          }
          return f
        })
      )
    }, 3000)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="space-y-5 sm:space-y-6" style={{ animation: 'var(--animate-in)' }}>
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 mb-1">
        <div>
          <h1 className="text-lg sm:text-xl font-bold m-0" style={{ color: 'var(--color-text-primary)' }}>
            Controle Logístico & Malha de Frota
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
            Supervisão de rotas, janelas Gantt e check-in de entrega em campo
          </p>
        </div>

        <div className="w-full lg:w-auto flex flex-wrap items-center gap-2">
          <Link
            to="/motorista"
            className="w-full sm:w-auto justify-center px-3.5 py-2 rounded-lg text-xs font-bold no-underline transition-transform hover:scale-105 flex items-center gap-1.5"
            style={{
              background: 'rgba(0, 155, 152, 0.14)',
              color: 'var(--color-elis-teal)',
              border: '1px solid rgba(0, 155, 152, 0.35)',
            }}
          >
            📱 Abrir App Motorista
          </Link>

          <select
            className="flex-1 sm:flex-initial text-xs px-3 py-2 rounded-lg outline-none"
            style={{
              background: 'var(--color-surface-2)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--color-text-primary)',
            }}
            value={statusFiltro}
            onChange={e => setStatusFiltro(e.target.value)}
          >
            <option value="todos">Todos os Veículos</option>
            <option value="em_rota">🟢 Em Rota</option>
            <option value="carregando">🔵 Carregando Doca</option>
            <option value="atrasado">🔴 Desvio de ETA</option>
            <option value="manutencao">⚙️ Manutenção</option>
          </select>

          <div className="flex rounded-lg p-1" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}>
            <button
              onClick={() => setViewMode('list')}
              className="px-3 py-1.5 text-xs font-bold rounded-md transition-all whitespace-nowrap"
              style={{
                background: viewMode === 'list' ? 'var(--color-elis-teal)' : 'transparent',
                color: viewMode === 'list' ? '#fff' : 'var(--color-text-muted)',
              }}
            >
              📋 Frota
            </button>
            <button
              onClick={() => setViewMode('gantt')}
              className="px-3 py-1.5 text-xs font-bold rounded-md transition-all whitespace-nowrap"
              style={{
                background: viewMode === 'gantt' ? 'var(--color-elis-teal)' : 'transparent',
                color: viewMode === 'gantt' ? '#fff' : 'var(--color-text-muted)',
              }}
            >
              📊 Gantt
            </button>
          </div>
        </div>
      </div>

      {/* Global KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <LogisticaKPICard
          title="OTD (Entregas no Prazo)"
          value="91.4%"
          icon="🚚"
          accent="var(--color-status-ok)"
          onClick={() => setActiveModal('Detalhamento — Entregas no Prazo')}
        />
        <LogisticaKPICard
          title="Desvios de Rota"
          value="1"
          icon="⚠️"
          accent="var(--color-status-danger)"
          onClick={() => setActiveModal('Detalhamento — Em Atraso')}
        />
        <LogisticaKPICard
          title="Km Rodados (Turno)"
          value={`${Math.floor(fleet.reduce((acc, f) => acc + f.kmPercorrido, 0))} km`}
          icon="🛣️"
          onClick={() => setActiveModal('Detalhamento — Km Rodados')}
        />
        <LogisticaKPICard
          title="Veículos em Trânsito"
          value={fleet.filter(f => f.status === 'em_rota' || f.status === 'atrasado').length}
          icon="📍"
          onClick={() => setActiveModal('Detalhamento — Veículos Ativos')}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        <div className="lg:col-span-2 flex flex-col min-w-0">
          {viewMode === 'list' ? (
            <div className="card-glass p-4 sm:p-6 rounded-xl flex-1">
              <h3 className="font-bold text-sm sm:text-base mb-4 m-0" style={{ color: 'var(--color-text-primary)' }}>
                Posição da Frota Regional CNN
              </h3>
              <div className="space-y-3 sm:space-y-3.5 mt-3 sm:mt-4">
                {fleet
                  .filter(f => statusFiltro === 'todos' || f.status === statusFiltro)
                  .map(truck => (
                    <TruckRow key={truck.id} truck={truck} />
                  ))}
              </div>
            </div>
          ) : (
            <GanttTimeline />
          )}
        </div>

        <div className="card-glass p-4 sm:p-6 rounded-xl flex flex-col gap-4 sm:gap-5">
          <h3 className="font-bold text-sm sm:text-base m-0" style={{ color: 'var(--color-text-primary)' }}>
            Indicadores de Malha
          </h3>

          <div className="p-4 rounded-xl" style={{ background: 'var(--color-surface-2)' }}>
            <p className="text-xs font-medium mb-1.5" style={{ color: 'var(--color-text-muted)' }}>
              Ciclo Médio Doca → Hospital → Retorno
            </p>
            <p className="text-2xl font-bold font-mono" style={{ color: 'var(--color-text-primary)' }}>
              1h 42m
            </p>
            <p className="text-xs mt-1" style={{ color: 'var(--color-status-ok)' }}>
              ↓ 12% vs. média trimestral
            </p>
          </div>

          <div className="p-4 rounded-xl" style={{ background: 'var(--color-surface-2)' }}>
            <p className="text-xs font-medium mb-3" style={{ color: 'var(--color-text-muted)' }}>
              Motivos de Retenção Externa
            </p>
            <ul className="space-y-2 text-xs m-0 p-0 list-none">
              <li className="flex justify-between">
                <span>Retenção viária urbana</span>
                <span className="font-mono font-bold">2</span>
              </li>
              <li className="flex justify-between">
                <span>Fila em doca hospitalar</span>
                <span className="font-mono font-bold">1</span>
              </li>
              <li className="flex justify-between">
                <span>Manutenção preventiva programada</span>
                <span className="font-mono font-bold">1</span>
              </li>
            </ul>
          </div>

          <div
            className="mt-auto p-4 rounded-xl"
            style={{
              background: 'rgba(0,155,152,0.08)',
              border: '1px solid rgba(0,155,152,0.25)',
            }}
          >
            <p className="text-xs font-bold mb-1" style={{ color: 'var(--color-elis-teal)' }}>
              📲 Check-in Last-Mile Integrado
            </p>
            <p className="text-[11px] leading-relaxed mb-3" style={{ color: 'var(--color-text-secondary)' }}>
              Motoristas confirmam chegada e baixa de romaneio direto pelo celular, fechando o SLA da viagem.
            </p>
            <Link
              to="/motorista"
              className="block text-center py-2.5 sm:py-2 rounded-lg text-xs font-bold text-white no-underline transition-transform hover:scale-[1.02]"
              style={{ background: 'var(--color-elis-teal)' }}
            >
              Simular Visão do Motorista →
            </Link>
          </div>
        </div>
      </div>

      {activeModal && <DemoModal title={activeModal} onClose={() => setActiveModal(null)} />}
    </div>
  )
}

function LogisticaKPICard({
  title,
  value,
  icon,
  accent,
  onClick,
}: {
  title: string
  value: string | number
  icon: string
  accent?: string
  onClick?: () => void
}) {
  return (
    <div
      className="card-glass p-3.5 sm:p-5 rounded-xl flex items-center justify-between gap-2 kpi-card"
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={e => e.key === 'Enter' && onClick?.()}
    >
      <div className="min-w-0">
        <p className="text-[11px] sm:text-xs font-medium mb-1 leading-tight" style={{ color: 'var(--color-text-muted)' }}>
          {title}
        </p>
        <p className="text-xl sm:text-2xl font-bold font-mono" style={{ color: accent || 'var(--color-text-primary)' }}>
          {value}
        </p>
        {onClick && (
          <span className="text-[10px] mt-1.5 sm:mt-2 block" style={{ color: 'var(--color-text-muted)', opacity: 0.65 }}>
            Clique para detalhes
          </span>
        )}
      </div>
      <div className="text-2xl sm:text-3xl opacity-80 shrink-0">{icon}</div>
    </div>
  )
}

function TruckRow({ truck }: { truck: any }) {
  let statusColor = 'var(--color-text-muted)'
  let statusLabel = 'Indefinido'
  let isMoving = false

  switch (truck.status) {
    case 'em_rota':
      statusColor = 'var(--color-elis-teal)'
      statusLabel = 'Em Rota'
      isMoving = true
      break
    case 'atrasado':
      statusColor = 'var(--color-status-danger)'
      statusLabel = 'Desvio ETA'
      isMoving = true
      break
    case 'carregando':
      statusColor = 'var(--color-status-warning)'
      statusLabel = 'Carregando'
      break
    case 'manutencao':
      statusColor = 'var(--color-text-muted)'
      statusLabel = 'Manutenção'
      break
  }

  return (
    <div className="p-4 rounded-lg transition-all" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}>
      <div className="flex justify-between items-center mb-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full flex items-center justify-center text-lg" style={{ background: `${statusColor}22` }}>
            🚛
          </div>
          <div>
            <h4 className="font-bold text-sm m-0" style={{ color: 'var(--color-text-primary)' }}>
              {truck.id}
            </h4>
            <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              {truck.driver}
            </p>
          </div>
        </div>
        <div className="text-right">
          <div
            className="px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wide mb-1 inline-block"
            style={{ background: `${statusColor}22`, color: statusColor }}
          >
            {statusLabel}
          </div>
          <p className="text-xs font-mono" style={{ color: 'var(--color-text-muted)' }}>
            ETA: {truck.eta}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-4 text-xs mt-2">
        <div className="flex-1">
          <div className="flex justify-between mb-1" style={{ color: 'var(--color-text-muted)' }}>
            <span>Planta CNN</span>
            <span>{truck.dest}</span>
          </div>
          <div className="progress-track" style={{ height: '6px' }}>
            <div
              className="progress-fill"
              style={{
                width: `${truck.progress}%`,
                background: statusColor,
                transition: 'width 2s ease-out',
              }}
            />
            {isMoving && (
              <div
                className="absolute top-0 bottom-0 text-[10px] drop-shadow-md"
                style={{
                  left: `calc(${truck.progress}% - 8px)`,
                  transition: 'left 2s ease-out',
                  zIndex: 10,
                }}
              >
                🚚
              </div>
            )}
          </div>
        </div>

        <div className="w-20 text-right font-mono font-medium" style={{ color: 'var(--color-text-secondary)' }}>
          {truck.kmPercorrido > 0 ? `${truck.kmPercorrido.toFixed(1)} km` : '---'}
        </div>
      </div>
    </div>
  )
}
