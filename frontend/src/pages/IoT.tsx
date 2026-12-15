import { useState, useEffect } from 'react'
import DemoModal from '../components/DemoModal'
import { useOmnichannel } from '../components/NotificationPreviewModal'

export default function EficienciaOperacional() {
  const [machines, setMachines] = useState([
    { id: 'M-01', name: 'Calandra 1', state: 'running', oee: 92, a: 98, p: 95, q: 99, temp: 45, vibration: 1.2, power: 15.4, debitoImpact: 0 },
    { id: 'M-02', name: 'Calandra 2', state: 'running', oee: 88, a: 95, p: 94, q: 98, temp: 48, vibration: 1.5, power: 16.2, debitoImpact: 1.5 },
    { id: 'M-03', name: 'Lavadora Contínua', state: 'maintenance', oee: 0, a: 0, p: 0, q: 0, temp: 22, vibration: 0.1, power: 0.5, debitoImpact: 0 },
    { id: 'M-04', name: 'Secadora A', state: 'running', oee: 95, a: 99, p: 98, q: 98, temp: 85, vibration: 2.1, power: 22.0, debitoImpact: 2.0 },
    { id: 'M-05', name: 'Secadora B', state: 'idle', oee: 0, a: 100, p: 0, q: 0, temp: 30, vibration: 0.2, power: 1.2, debitoImpact: 0 },
  ])
  const [activeModal, setActiveModal] = useState<string | null>(null)
  const [statusFiltro, setStatusFiltro] = useState<string>('todas')

  useEffect(() => {
    const interval = setInterval(() => {
      setMachines(prev =>
        prev.map(m => {
          if (m.state !== 'running') return m
          const nextP = Math.min(100, Math.max(70, m.p + (Math.random() * 2 - 1)))
          return {
            ...m,
            temp: m.temp + (Math.random() * 1.6 - 0.8),
            vibration: Math.max(0.1, m.vibration + (Math.random() * 0.3 - 0.15)),
            power: Math.max(10, m.power + (Math.random() * 1.4 - 0.7)),
            p: nextP,
            oee: (m.a * nextP * m.q) / 10000,
          }
        })
      )
    }, 2500)
    return () => clearInterval(interval)
  }, [])

  const runningMachines = machines.filter(m => m.state === 'running')
  const avgOee = runningMachines.reduce((acc, m) => acc + m.oee, 0) / (runningMachines.length || 1)

  return (
    <div className="space-y-5 sm:space-y-6" style={{ animation: 'var(--animate-in)' }}>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-1">
        <div>
          <h1 className="text-lg sm:text-xl font-bold m-0" style={{ color: 'var(--color-text-primary)' }}>
            Eficiência Operacional (OEE & Telemetria)
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
            Disponibilidade, performance e sobrecarga de maquinário da Planta CNN
          </p>
        </div>
        <div className="w-full sm:w-auto flex flex-wrap items-center gap-2.5">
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
            <option value="todas">Todas as Máquinas</option>
            <option value="running">🟢 Em Operação</option>
            <option value="idle">🟡 Em Standby</option>
            <option value="maintenance">🔴 Em Manutenção</option>
          </select>
          <div
            className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap"
            style={{ background: 'rgba(0,155,152,0.15)', color: 'var(--color-elis-teal)' }}
          >
            <span className="realtime-dot" /> Telemetria Ativa
          </div>
        </div>
      </div>

      {/* Global Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        <IoTKPICard
          title="Máquinas Ativas"
          value={`${runningMachines.length}/${machines.length}`}
          icon="🏭"
          onClick={() => setActiveModal('Detalhamento — Máquinas Ativas')}
        />
        <IoTKPICard
          title="OEE Médio Ativo"
          value={`${avgOee.toFixed(1)}%`}
          icon="📈"
          onClick={() => setActiveModal('Detalhamento — OEE Médio')}
        />
        <IoTKPICard
          title="Demanda Elétrica (kW)"
          value={machines.reduce((acc, m) => acc + m.power, 0).toFixed(1)}
          icon="⚡"
          onClick={() => setActiveModal('Detalhamento — Consumo Atual')}
        />
        <IoTKPICard
          title="Sobrecarga D-1"
          value={`${machines.reduce((acc, m) => acc + (m.debitoImpact || 0), 0).toFixed(1)}h`}
          icon="⚠️"
          accent="var(--color-status-danger)"
          onClick={() => setActiveModal('Detalhamento — Sobrecarga')}
        />
      </div>

      {/* Machines Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
        {machines
          .filter(m => statusFiltro === 'todas' || m.state === statusFiltro)
          .map(m => (
            <MachineCard key={m.id} machine={m} />
          ))}
      </div>

      {activeModal && <DemoModal title={activeModal} onClose={() => setActiveModal(null)} />}
    </div>
  )
}

function IoTKPICard({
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
      className="card-glass p-3.5 sm:p-4 rounded-xl flex items-center justify-between gap-2 kpi-card"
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
          <span className="text-[10px] mt-1.5 block" style={{ color: 'var(--color-text-muted)', opacity: 0.65 }}>
            Clique para detalhes
          </span>
        )}
      </div>
      <div className="text-2xl sm:text-3xl opacity-80 shrink-0">{icon}</div>
    </div>
  )
}

function MachineCard({ machine }: { machine: any }) {
  const { dispatchAlert, sending } = useOmnichannel()
  const isRunning = machine.state === 'running'
  const isMaintenance = machine.state === 'maintenance'

  const statusColor = isRunning
    ? 'var(--color-status-ok)'
    : isMaintenance
    ? 'var(--color-status-danger)'
    : 'var(--color-status-warning)'
  const statusText = isRunning ? 'Em Operação' : isMaintenance ? 'Manutenção' : 'Standby'

  return (
    <div className="card-glass p-5 rounded-xl flex flex-col justify-between" style={{ borderTop: `4px solid ${statusColor}` }}>
      <div className="flex justify-between items-start mb-4">
        <div>
          <h3 className="font-bold text-lg m-0" style={{ color: 'var(--color-text-primary)' }}>
            {machine.name}
          </h3>
          <p className="text-xs font-mono mt-1" style={{ color: 'var(--color-text-muted)' }}>
            TAG: {machine.id}
          </p>
        </div>
        <div
          className="px-2 py-1 rounded text-xs font-bold uppercase tracking-wider"
          style={{ background: `${statusColor}22`, color: statusColor }}
        >
          {statusText}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 mt-1 mb-4">
        <SensorValue label="OEE Global" value={`${machine.oee.toFixed(1)}%`} icon="⚙️" disabled={!isRunning} />
        <SensorValue label="Potência" value={`${machine.power.toFixed(1)} kW`} icon="⚡" disabled={!isRunning} />
        <SensorValue label="Temperatura" value={`${machine.temp.toFixed(1)} °C`} icon="🌡️" disabled={isMaintenance} />
        <SensorValue label="Vibração" value={`${machine.vibration.toFixed(2)} mm/s`} icon="〰️" disabled={!isRunning} />
      </div>

      <div className="space-y-2 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
        <p className="text-[10px] font-bold uppercase tracking-wider mb-2" style={{ color: 'var(--color-text-muted)' }}>
          Composição OEE
        </p>
        <div className="flex justify-between text-xs">
          <span>Disponibilidade</span>
          <span className="font-mono">{machine.a.toFixed(1)}%</span>
        </div>
        <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
          <div className="h-full bg-blue-500 transition-all duration-700" style={{ width: `${machine.a}%` }} />
        </div>

        <div className="flex justify-between text-xs pt-1">
          <span>Performance</span>
          <span className="font-mono">{machine.p.toFixed(1)}%</span>
        </div>
        <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
          <div className="h-full bg-amber-500 transition-all duration-700" style={{ width: `${machine.p}%` }} />
        </div>

        <div className="flex justify-between text-xs pt-1">
          <span>Qualidade</span>
          <span className="font-mono">{machine.q.toFixed(1)}%</span>
        </div>
        <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
          <div className="h-full bg-emerald-500 transition-all duration-700" style={{ width: `${machine.q}%` }} />
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {machine.debitoImpact > 0 && (
          <div
            className="p-3 rounded-lg text-xs"
            style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)' }}
          >
            <p className="text-red-400 font-bold flex items-center gap-1">
              <span>⚠️</span> Sobrecarga D-1
            </p>
            <p style={{ color: 'var(--color-text-secondary)' }} className="mt-1">
              +{machine.debitoImpact.toFixed(1)}h adicionais hoje para absorver passivo do turno anterior.
            </p>
          </div>
        )}

        {(machine.oee <= 50 || isMaintenance) && (
          <button
            disabled={sending}
            onClick={() => {
              const chartConfig = JSON.stringify({
                type: 'bar',
                data: {
                  labels: ['Calandra 1', 'Calandra 2', machine.name, 'Secadora A'],
                  datasets: [
                    {
                      label: 'OEE (%)',
                      data: [92, 88, Math.round(machine.oee), 95],
                      backgroundColor: ['#10b981', '#10b981', isMaintenance ? '#ef4444' : '#f59e0b', '#10b981'],
                    },
                  ],
                },
              })
              const chartUrl = `https://quickchart.io/chart?w=520&h=280&c=${encodeURIComponent(chartConfig)}`

              const text =
                `🔧 *ALERTA DE ENGENHARIA & MANUTENÇÃO (OEE)* 🔧\n\n` +
                `Equipamento: *${machine.name}* (${machine.id})\n` +
                `Status: *${statusText}*\n` +
                `OEE Atual: *${machine.oee.toFixed(1)}%*\n\n` +
                `Recomendação: Balancear lotes para equipamentos em standby para proteger SLA de expedição.\n` +
                `_Dataelytics Elis • Planta CNN_`

              dispatchAlert({
                titulo: `Alerta de Gargalo — ${machine.name}`,
                mensagem: text,
                cliente: `Engenharia Planta CNN (${machine.id})`,
                tipo: isMaintenance ? 'atrasado' : 'proximo_limite',
                media_url: chartUrl,
              })
            }}
            className="w-full flex items-center justify-center gap-2 whitespace-nowrap px-4 py-2.5 rounded-lg text-xs font-bold transition-transform hover:scale-[1.02] shadow-lg disabled:opacity-50"
            style={{ background: isMaintenance ? '#ef4444' : '#f59e0b', color: 'white' }}
          >
            <span>📲</span>
            Alertar Gargalo de Máquina
          </button>
        )}
      </div>
    </div>
  )
}

function SensorValue({ label, value, icon, disabled }: { label: string; value: string; icon: string; disabled: boolean }) {
  return (
    <div className={`p-3 rounded-lg ${disabled ? 'opacity-45' : ''}`} style={{ background: 'var(--color-surface-3)' }}>
      <div className="flex items-center gap-2 mb-1">
        <span className="text-sm">{icon}</span>
        <span className="text-[10px] font-medium" style={{ color: 'var(--color-text-muted)' }}>
          {label}
        </span>
      </div>
      <div className="font-mono font-bold text-sm" style={{ color: 'var(--color-text-primary)' }}>
        {disabled ? '—' : value}
      </div>
    </div>
  )
}
