import React, { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { CNN_PLANTS, type ElisPlant } from '../data/plants'
import { useLanguage } from '../i18n/LanguageContext'

const DATE_STORAGE_KEY = 'elis_operational_date'
const PLANT_STORAGE_KEY = 'datalytics_active_plant_v2'
const DEFAULT_PLANT_ID = 'ananindeua'

export function getTodayBRTISO(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date())
    const y = parts.find(p => p.type === 'year')?.value
    const m = parts.find(p => p.type === 'month')?.value
    const d = parts.find(p => p.type === 'day')?.value
    if (y && m && d) return `${y}-${m}-${d}`
  } catch {
    // fallback to local clock
  }
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function formatISOToBR(iso: string): string {
  if (!iso) return 'Hoje'
  const clean = iso.slice(0, 10)
  const parts = clean.split('-')
  if (parts.length !== 3) return iso
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

interface OperationalContextValue {
  selectedDate: string
  setSelectedDate: (date: string) => void
  resetToToday: () => void
  isCustomDate: boolean
  dateDisplayLabel: string
  selectedPlant: ElisPlant
  selectedPlantFilter: string
  setSelectedPlantId: (plantId: string) => void
}

const OperationalContext = createContext<OperationalContextValue | null>(null)

export function OperationalProvider({ children }: { children: React.ReactNode }) {
  const { locale, t } = useLanguage()
  const [selectedDate, setSelectedDateState] = useState<string>(() => {
    if (typeof window === 'undefined') return ''
    return sessionStorage.getItem(DATE_STORAGE_KEY) || ''
  })

  const [plantId, setPlantIdState] = useState<string>(() => {
    if (typeof window === 'undefined') return DEFAULT_PLANT_ID
    const stored = localStorage.getItem(PLANT_STORAGE_KEY)
    return stored && CNN_PLANTS.some(p => p.id === stored) ? stored : DEFAULT_PLANT_ID
  })

  const setSelectedDate = useCallback((date: string) => {
    const today = getTodayBRTISO()
    const normalized = !date || date === today ? '' : date.slice(0, 10)
    setSelectedDateState(normalized)
    if (typeof window !== 'undefined') {
      if (normalized) {
        sessionStorage.setItem(DATE_STORAGE_KEY, normalized)
      } else {
        sessionStorage.removeItem(DATE_STORAGE_KEY)
      }
    }
  }, [])

  const resetToToday = useCallback(() => {
    setSelectedDateState('')
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(DATE_STORAGE_KEY)
    }
  }, [])

  const setSelectedPlantId = useCallback((id: string) => {
    const valid = CNN_PLANTS.some(p => p.id === id) ? id : DEFAULT_PLANT_ID
    setPlantIdState(valid)
    if (typeof window !== 'undefined') {
      localStorage.setItem(PLANT_STORAGE_KEY, valid)
    }
  }, [])

  const selectedPlant = useMemo(
    () => CNN_PLANTS.find(p => p.id === plantId) ?? CNN_PLANTS[0],
    [plantId]
  )

  const selectedPlantFilter = selectedPlant.dbValue

  const todayISO = getTodayBRTISO()
  const isCustomDate = Boolean(selectedDate && selectedDate !== todayISO)
  const formattedDate = new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${isCustomDate ? selectedDate : todayISO}T12:00:00Z`))
  const dateDisplayLabel = isCustomDate ? formattedDate : `${t('common.today')} (${formattedDate})`

  const value = useMemo(
    () => ({
      selectedDate,
      setSelectedDate,
      resetToToday,
      isCustomDate,
      dateDisplayLabel,
      selectedPlant,
      selectedPlantFilter,
      setSelectedPlantId,
    }),
    [
      selectedDate,
      setSelectedDate,
      resetToToday,
      isCustomDate,
      dateDisplayLabel,
      selectedPlant,
      selectedPlantFilter,
      setSelectedPlantId,
    ]
  )

  return <OperationalContext.Provider value={value}>{children}</OperationalContext.Provider>
}

export function useOperational() {
  const ctx = useContext(OperationalContext)
  if (!ctx) {
    throw new Error('useOperational deve ser usado dentro de OperationalProvider')
  }
  return ctx
}
