import { useEffect, useRef, useState } from 'react'
import { CNN_PLANTS, PLANT_SCOPES } from '../data/plants'
import { useLanguage } from '../i18n/LanguageContext'
import { useOperational } from '../contexts/OperationalContext'
import { Icons } from './Icons'

export default function PlantSelect({ fullWidth = false }: { fullWidth?: boolean }) {
  const { lang } = useLanguage()
  const { selectedPlant, setSelectedPlantId } = useOperational()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  const current = selectedPlant

  useEffect(() => {
    const sync = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail
      if (detail) setSelectedPlantId(detail)
    }
    window.addEventListener('plant-change', sync)
    return () => window.removeEventListener('plant-change', sync)
  }, [setSelectedPlantId])

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  const select = (id: string) => {
    setSelectedPlantId(id)
    window.dispatchEvent(new CustomEvent('plant-change', { detail: id }))
    setOpen(false)
  }

  const labels = {
    pt: {
      scopes: 'Escopo Global',
      scopeNames: { todas: 'Consolidado (Todas)', cnn: 'Planta CNN (Padrão)' },
      co: 'Norte & Centro-Oeste',
      ne: 'Nordeste',
      pilot: 'Piloto',
      unit: 'Unidade Regional CNN',
    },
    en: {
      scopes: 'Global Scope',
      scopeNames: { todas: 'Consolidated (All Plants)', cnn: 'CNN Plant (Default)' },
      co: 'North & Midwest',
      ne: 'Northeast',
      pilot: 'Pilot',
      unit: 'CNN Regional Plant',
    },
    fr: {
      scopes: 'Périmètre Global',
      scopeNames: { todas: 'Consolidé (Toutes)', cnn: 'Usine CNN (Défaut)' },
      co: 'Nord & Centre-Ouest',
      ne: 'Nord-Est',
      pilot: 'Pilote',
      unit: 'Usine Régionale CNN',
    },
  }[lang]

  const scopeIds = new Set(PLANT_SCOPES.map(s => s.id))
  const regionalPlants = CNN_PLANTS.filter(p => !scopeIds.has(p.id))
  const coPlants = regionalPlants.filter(p => p.cluster === 'co_norte')
  const nePlants = regionalPlants.filter(p => p.cluster === 'nordeste')

  const displayName = (p: { id: string; name: string }) =>
    p.id === 'todas' || p.id === 'cnn' ? labels.scopeNames[p.id] : p.name

  return (
    <div ref={ref} className={`relative ${fullWidth ? 'w-full' : ''}`}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className={`flex items-center gap-1.5 h-9 px-3 rounded-full text-xs font-semibold text-white transition-colors ${
          fullWidth ? 'w-full justify-between rounded-xl h-10' : ''
        }`}
        style={{
          background: 'rgba(255,255,255,.14)',
          border: '1px solid rgba(255,255,255,.26)',
        }}
        title={`${labels.unit}: ${displayName(current)} (${current.uf})`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <Icons.Building className="w-3.5 h-3.5 shrink-0 opacity-90" />
          <span className="truncate max-w-[130px] sm:max-w-[165px]">{displayName(current)}</span>
          <span className="text-[10px] opacity-80 font-mono">({current.uf})</span>
        </span>
        <svg className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor">
          <path d="M5.5 7.5L10 12l4.5-4.5z" />
        </svg>
      </button>

      {open && (
        <div
          className={`absolute z-[70] mt-2 rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden ${
            fullWidth ? 'left-0 right-0' : 'right-0 w-72 max-w-[calc(100vw-24px)]'
          }`}
          style={{ animation: 'zoom-in-95 .15s ease-out' }}
        >
          <div className="px-3.5 py-2.5 text-[11px] font-bold text-white flex items-center justify-between" style={{ background: 'var(--brand-gradient-h)' }}>
            <span>{labels.unit}</span>
            <span className="opacity-85 font-mono">{regionalPlants.length}</span>
          </div>
          <div className="max-h-72 overflow-y-auto p-1.5 space-y-2">
            <div>
              <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">{labels.scopes}</p>
              {PLANT_SCOPES.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => select(p.id)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                    p.id === current.id ? 'bg-sky-50 text-[#1E6FB8] font-bold' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">{displayName(p)}</span>
                  {p.id === current.id && <span className="text-[#1E6FB8] font-extrabold">✓</span>}
                </button>
              ))}
            </div>

            <div className="border-t border-slate-100 pt-1.5">
              <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">{labels.co} ({coPlants.length})</p>
              {coPlants.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => select(p.id)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                    p.id === current.id ? 'bg-sky-50 text-[#1E6FB8] font-bold' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">{p.name} <span className="text-[10px] text-slate-400 font-mono">· {p.uf}</span></span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {p.isPilot && (
                      <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-cyan-100 text-cyan-800 uppercase">
                        {labels.pilot}
                      </span>
                    )}
                    {p.id === current.id && <span className="text-[#1E6FB8] font-extrabold">✓</span>}
                  </span>
                </button>
              ))}
            </div>

            <div className="border-t border-slate-100 pt-1.5">
              <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">{labels.ne} ({nePlants.length})</p>
              {nePlants.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => select(p.id)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                    p.id === current.id ? 'bg-sky-50 text-[#1E6FB8] font-bold' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">{p.name} <span className="text-[10px] text-slate-400 font-mono">· {p.uf}</span></span>
                  {p.id === current.id && <span className="text-[#1E6FB8] font-extrabold">✓</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
