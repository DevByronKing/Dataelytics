import { useLanguage } from '../i18n/LanguageContext'
import { Icons } from './Icons'

export interface FilterOption {
  value: string
  label: string
}

export interface FilterConfig {
  key: string
  label: string
  options: FilterOption[]
  value: string
  onChange: (val: string) => void
}

interface FilterBarProps {
  filters: FilterConfig[]
}

export default function FilterBar({ filters }: FilterBarProps) {
  const { t } = useLanguage()
  if (!filters || filters.length === 0) return null

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-muted)]">
        <Icons.Sliders className="w-3.5 h-3.5" /> {t('common.filters')}
      </span>

      {filters.map(filter => (
        <div key={filter.key} className="flex items-center gap-1.5">
          <label htmlFor={`filter-${filter.key}`} className="text-[11px] text-[var(--color-text-muted)] font-semibold uppercase tracking-wider">
            {filter.label}
          </label>
          <select
            id={`filter-${filter.key}`}
            value={filter.value}
            onChange={e => filter.onChange(e.target.value)}
            className="text-xs font-medium bg-[var(--color-surface-2)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#1E6FB8]/30 text-[var(--color-text-primary)] cursor-pointer appearance-none min-w-[115px]"
            style={{
              WebkitAppearance: 'none',
              MozAppearance: 'none',
              appearance: 'none',
              backgroundImage: `url("data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2220%22%20height%3D%2220%22%20fill%3D%22%236B7A94%22%3E%3Cpath%20d%3D%22M5.5%207.5L10%2012l4.5-4.5z%22%2F%3E%3C%2Fsvg%3E")`,
              backgroundRepeat: 'no-repeat',
              backgroundPosition: 'right .45rem center',
              backgroundSize: '1rem',
              paddingRight: '1.8rem',
            }}
          >
            {filter.options.map(opt => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  )
}
