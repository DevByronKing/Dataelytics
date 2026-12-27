import { useEffect, useRef, useState } from 'react'
import { CNN_PLANTS, PLANT_SCOPES } from '../data/plants'
import { useOperational } from '../contexts/OperationalContext'

export default function PlantSelect({ compact = false }: { compact?: boolean }) {
  const { selectedPlant, setSelectedPlantId } = useOperational()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    if (open) {
      document.addEventListener('mousedown', onDoc)
      return () => document.removeEventListener('mousedown', onDoc)
    }
  }, [open])

  const scopeIds = new Set(PLANT_SCOPES.map(s => s.id))
  const coPlants = CNN_PLANTS.filter(p => !scopeIds.has(p.id) && p.cluster === 'co_norte')
  const nePlants = CNN_PLANTS.filter(p => !scopeIds.has(p.id) && p.cluster === 'nordeste')

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-1.5 h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg text-xs font-semibold transition-all hover:scale-[1.02]"
        style={{
          background: 'var(--color-surface-2)',
          border: `1px solid ${open ? 'var(--color-elis-teal)' : 'var(--border-subtle)'}`,
          color: 'var(--color-text-primary)',
        }}
        title={`Filtro de planta: ${selectedPlant.name} (${selectedPlant.uf})`}
      >
        <span className="text-xs shrink-0">🏭</span>
        <span className={`truncate ${compact ? 'max-w-[90px] sm:max-w-[150px]' : 'max-w-[120px] sm:max-w-[175px]'}`}>
          {selectedPlant.name}
        </span>
        <span
          className="text-[10px] font-mono px-1 py-0.2 rounded shrink-0 hidden sm:inline"
          style={{ color: 'var(--color-elis-teal)' }}
        >
          {selectedPlant.uf}
        </span>
        <span className="text-[10px] opacity-70 shrink-0">{open ? '▴' : '▾'}</span>
      </button>

      {open && (
        <div
          className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-72 rounded-2xl shadow-2xl overflow-hidden z-[70]"
          style={{
            background: 'var(--color-surface-1)',
            border: '1px solid var(--glass-border)',
            animation: 'var(--animate-in)',
          }}
        >
          <div
            className="px-3.5 py-2.5 text-xs font-bold flex items-center justify-between border-b"
            style={{
              background: 'var(--color-surface-2)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--color-text-primary)',
            }}
          >
            <span>🏭 Escopo / Regional CNN</span>
            <span className="text-[10px] font-mono" style={{ color: 'var(--color-elis-teal)' }}>
              ELIS BRASIL
            </span>
          </div>

          <div className="max-h-72 overflow-y-auto p-1.5 space-y-2">
            <div>
              <p
                className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--color-text-muted)' }}
              >
                Escopo Global
              </p>
              {PLANT_SCOPES.map(p => {
                const active = p.id === selectedPlant.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPlantId(p.id)
                      setOpen(false)
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-colors hover:bg-white/5"
                    style={{
                      background: active ? 'rgba(0, 155, 152, 0.14)' : 'transparent',
                      color: active ? 'var(--color-elis-teal)' : 'var(--color-text-primary)',
                      fontWeight: active ? 700 : 500,
                    }}
                  >
                    <span className="truncate">{p.name}</span>
                    {active && <span>✓</span>}
                  </button>
                )
              })}
            </div>

            <div className="border-t pt-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
              <p
                className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--color-text-muted)' }}
              >
                Norte & Centro-Oeste ({coPlants.length})
              </p>
              {coPlants.map(p => {
                const active = p.id === selectedPlant.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPlantId(p.id)
                      setOpen(false)
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-colors hover:bg-white/5"
                    style={{
                      background: active ? 'rgba(0, 155, 152, 0.14)' : 'transparent',
                      color: active ? 'var(--color-elis-teal)' : 'var(--color-text-primary)',
                      fontWeight: active ? 700 : 500,
                    }}
                  >
                    <span className="truncate">
                      {p.name}{' '}
                      <span className="text-[10px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
                        · {p.uf}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {p.isPilot && (
                        <span
                          className="px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase"
                          style={{ background: 'rgba(0, 155, 152, 0.18)', color: 'var(--color-elis-teal)' }}
                        >
                          Piloto
                        </span>
                      )}
                      {active && <span>✓</span>}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="border-t pt-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
              <p
                className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--color-text-muted)' }}
              >
                Nordeste ({nePlants.length})
              </p>
              {nePlants.map(p => {
                const active = p.id === selectedPlant.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPlantId(p.id)
                      setOpen(false)
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-colors hover:bg-white/5"
                    style={{
                      background: active ? 'rgba(0, 155, 152, 0.14)' : 'transparent',
                      color: active ? 'var(--color-elis-teal)' : 'var(--color-text-primary)',
                      fontWeight: active ? 700 : 500,
                    }}
                  >
                    <span className="truncate">
                      {p.name}{' '}
                      <span className="text-[10px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
                        · {p.uf}
                      </span>
                    </span>
                    {active && <span>✓</span>}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
