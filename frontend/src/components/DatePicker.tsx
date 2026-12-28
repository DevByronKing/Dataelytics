import { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react'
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
  const [popoverPosition, setPopoverPosition] = useState<{ top: number; left: number } | null>(null)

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

  const positionPopover = useCallback(() => {
    const trigger = containerRef.current?.getBoundingClientRect()
    const popover = popoverRef.current
    if (!trigger || !popover) return

    const padding = 12
    const left = Math.max(
      padding,
      Math.min(trigger.left, window.innerWidth - popover.offsetWidth - padding),
    )
    const below = trigger.bottom + 8
    const top = below + popover.offsetHeight <= window.innerHeight - padding
      ? below
      : Math.max(padding, trigger.top - popover.offsetHeight - 8)

    setPopoverPosition({ top, left })
  }, [])

  useLayoutEffect(() => {
    if (!isOpen) {
      setPopoverPosition(null)
      return
    }

    positionPopover()
    window.addEventListener('resize', positionPopover)
    document.addEventListener('scroll', positionPopover, true)
    return () => {
      window.removeEventListener('resize', positionPopover)
      document.removeEventListener('scroll', positionPopover, true)
    }
  }, [isOpen, locale, positionPopover, viewMonth, viewYear])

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
  const todayDisplay = today
    ? new Intl.DateTimeFormat(locale, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(Date.UTC(today.year, today.month, today.day)))
    : todayStr

  return (
    <div ref={containerRef} className="relative inline-block" id="date-picker" style={{ zIndex: 30 }}>
      {/* Trigger Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`date-picker-trigger flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors${isOpen ? ' is-open' : ''}`}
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
          className="date-picker-popover fixed z-50 rounded-xl"
          style={{
            top: popoverPosition?.top ?? 0,
            left: popoverPosition?.left ?? 0,
            visibility: popoverPosition ? 'visible' : 'hidden',
          }}
        >
          {/* Header */}
          <div className="date-picker-header flex items-center justify-between px-4 py-3">
            <button
              onClick={prevMonth}
              className="date-picker-nav w-8 h-8 rounded-lg flex items-center justify-center transition-colors text-lg font-bold"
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
              className="date-picker-nav w-8 h-8 rounded-lg flex items-center justify-center transition-colors text-lg font-bold"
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
                  className={`date-picker-day h-9 w-full rounded-lg text-sm font-medium transition-colors${isSelected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}`}
                  type="button"
                >
                  {day}
                </button>
              )
            })}
          </div>

          {/* Footer */}
          <div className="date-picker-footer flex items-center justify-between px-4 py-2.5">
            <button
              onClick={goToToday}
              className="date-picker-today text-xs font-bold px-3 py-1.5 rounded-lg transition-all hover:scale-105"
              type="button"
            >
              📅 {t('common.today')}
            </button>
            <span className="text-[10px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
              {todayDisplay}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
