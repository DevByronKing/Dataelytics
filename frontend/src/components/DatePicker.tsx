import { useState, useRef, useEffect } from 'react'
import { getTodayBRTISO } from '../contexts/OperationalContext'
import { useLanguage } from '../i18n/LanguageContext'

interface DatePickerProps {
  value: string          // "YYYY-MM-DD" or ""
  onChange: (date: string) => void
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

function getFirstDayOfWeek(year: number, month: number): number {
  return new Date(year, month, 1).getDay()
}

function formatDateISO(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function parseDateISO(str: string): { year: number; month: number; day: number } | null {
  if (!str) return null
  const parts = str.split('-')
  if (parts.length !== 3) return null
  return { year: parseInt(parts[0]), month: parseInt(parts[1]) - 1, day: parseInt(parts[2]) }
}

export default function DatePicker({ value, onChange }: DatePickerProps) {
  const { locale, t } = useLanguage()
  const [isOpen, setIsOpen] = useState(false)
  const todayStr = getTodayBRTISO()
  const today = parseDateISO(todayStr)

  const parsed = parseDateISO(value)
  const [viewYear, setViewYear] = useState(parsed?.year ?? today?.year ?? new Date().getFullYear())
  const [viewMonth, setViewMonth] = useState(parsed?.month ?? today?.month ?? new Date().getMonth())

  const containerRef = useRef<HTMLDivElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const [dropUp, setDropUp] = useState(false)
  const [dropLeft, setDropLeft] = useState(false)

  // Close on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen])

  // Sync view to value changes
  useEffect(() => {
    const p = parseDateISO(value)
    if (p) {
      setViewYear(p.year)
      setViewMonth(p.month)
    }
  }, [value])

  // Calculate if the popover should drop up or to the left based on available space
  useEffect(() => {
    if (isOpen && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect()
      const spaceBelow = window.innerHeight - rect.bottom
      const spaceRight = window.innerWidth - rect.right

      setDropUp(spaceBelow < 380)
      setDropLeft(spaceRight < 320)
    }
  }, [isOpen])

  const daysInMonth = getDaysInMonth(viewYear, viewMonth)
  const weekStartsMonday = locale !== 'en-US'
  const firstDay = (getFirstDayOfWeek(viewYear, viewMonth) - (weekStartsMonday ? 1 : 0) + 7) % 7
  const weekdayLabels = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' })
      .format(new Date(Date.UTC(2024, 0, (weekStartsMonday ? 8 : 7) + index)))
  )
  const monthLabel = new Intl.DateTimeFormat(locale, { month: 'long' })
    .format(new Date(viewYear, viewMonth, 1))

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11)
      setViewYear(viewYear - 1)
    } else {
      setViewMonth(viewMonth - 1)
    }
  }

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0)
      setViewYear(viewYear + 1)
    } else {
      setViewMonth(viewMonth + 1)
    }
  }

  const selectDay = (day: number) => {
    onChange(formatDateISO(viewYear, viewMonth, day))
    setIsOpen(false)
  }

  const goToToday = () => {
    onChange(todayStr)
    const today = parseDateISO(todayStr)
    if (today) {
      setViewYear(today.year)
      setViewMonth(today.month)
    }
    setIsOpen(false)
  }

  const clearDate = () => {
    onChange('')
    setIsOpen(false)
  }

  const displayText = value
    ? (() => {
        const p = parseDateISO(value)
        if (!p) return value
        return new Intl.DateTimeFormat(locale, {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(new Date(Date.UTC(p.year, p.month, p.day)))
      })()
    : ''

  return (
    <div ref={containerRef} className="relative inline-block" id="date-picker" style={{ zIndex: 30 }}>
      {/* Trigger Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors"
        style={{
          background: 'var(--color-surface-2)',
          border: `1px solid ${isOpen ? 'var(--color-elis-teal)' : 'var(--border-subtle)'}`,
          color: value ? 'var(--color-text-primary)' : 'var(--color-text-muted)',
          boxShadow: isOpen ? '0 0 12px rgba(0, 155, 152, 0.2)' : 'none',
        }}
        type="button"
        aria-expanded={isOpen}
        aria-label={displayText || t('common.today')}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.7 }}>
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
        {displayText || t('common.today')}
        {value && (
          <span
            onClick={(e) => { e.stopPropagation(); clearDate() }}
            className="ml-1 hover:text-red-400 transition-colors cursor-pointer"
            title={t('date.clear')}
            aria-label={t('date.clear')}
          >
            ✕
          </span>
        )}
      </button>

      {/* Calendar Popover */}
      {isOpen && (
        <div
          ref={popoverRef}
          className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-auto mx-auto sm:mx-0 z-50 rounded-xl overflow-hidden"
          style={{
            ...(dropUp 
              ? { bottom: '100%', marginBottom: '8px' } 
              : { top: 'auto', marginTop: '8px' }),
            ...(typeof window !== 'undefined' && window.innerWidth >= 640
              ? {
                  ...(dropUp ? { bottom: '100%', marginBottom: '8px' } : { top: '100%', marginTop: '8px' }),
                  ...(dropLeft ? { right: 0 } : { left: 0 }),
                }
              : { top: '84px', bottom: 'auto' }),
            background: 'var(--color-surface-1)',
            border: '1px solid var(--border-subtle)',
            boxShadow: '0 18px 45px rgba(0, 0, 0, 0.24)',
            width: 'min(300px, calc(100vw - 24px))',
            animation: 'fadeIn 0.15s ease-out',
          }}
        >
          {/* Header */}
          <div
            className="flex items-center justify-between px-4 py-3"
            style={{
              background: 'var(--color-surface-2)',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <button
              onClick={prevMonth}
              className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors text-lg font-bold"
              style={{ color: 'var(--color-text-secondary)' }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--color-surface-3)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              type="button"
            >
              ‹
            </button>
            <span
              className="text-sm font-bold tracking-wide"
              style={{ color: 'var(--color-text-primary)' }}
            >
              {monthLabel} {viewYear}
            </span>
            <button
              onClick={nextMonth}
              className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors text-lg font-bold"
              style={{ color: 'var(--color-text-secondary)' }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--color-surface-3)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              type="button"
            >
              ›
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 px-3 pt-3 pb-1">
            {weekdayLabels.map((d, index) => (
              <div
                key={`${d}-${index}`}
                className="text-center text-[10px] font-bold uppercase tracking-widest py-1"
                style={{ color: 'var(--color-text-muted)' }}
              >
                {d}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 px-3 pb-2 gap-0.5">
            {/* Empty cells for offset */}
            {Array.from({ length: firstDay }, (_, i) => (
              <div key={`empty-${i}`} className="h-9" />
            ))}

            {Array.from({ length: daysInMonth }, (_, i) => {
              const day = i + 1
              const dateStr = formatDateISO(viewYear, viewMonth, day)
              const isSelected = dateStr === value
              const isToday = dateStr === todayStr

              return (
                <button
                  key={day}
                  onClick={() => selectDay(day)}
                  className="h-9 w-full rounded-lg text-sm font-medium transition-colors hover:bg-white/5"
                  style={{
                    background: isSelected
                      ? 'var(--color-elis-teal)'
                      : isToday
                      ? 'rgba(0, 155, 152, 0.12)'
                      : 'transparent',
                    color: isSelected
                      ? 'white'
                      : isToday
                      ? 'var(--color-elis-teal-light)'
                      : 'var(--color-text-secondary)',
                    border: isToday && !isSelected ? '1px solid rgba(0, 155, 152, 0.4)' : '1px solid transparent',
                    boxShadow: isSelected ? '0 0 12px rgba(0, 155, 152, 0.4)' : 'none',
                    fontWeight: isToday || isSelected ? '700' : '400',
                  }}
                  type="button"
                >
                  {day}
                </button>
              )
            })}
          </div>

          {/* Footer */}
          <div
            className="flex items-center justify-between px-4 py-2.5"
            style={{ borderTop: '1px solid var(--border-subtle)' }}
          >
            <button
              onClick={goToToday}
              className="text-xs font-bold px-3 py-1.5 rounded-lg transition-all hover:scale-105"
              style={{
                background: 'rgba(0, 155, 152, 0.1)',
                color: 'var(--color-elis-teal)',
                border: '1px solid rgba(0, 155, 152, 0.2)',
              }}
              type="button"
            >
              📅 {t('common.today')}
            </button>
            <span className="text-[10px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
              {todayStr.split('-').reverse().join('/')}
            </span>
          </div>
        </div>
      )}

      {/* Inline animation keyframe */}
      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(-4px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  )
}
