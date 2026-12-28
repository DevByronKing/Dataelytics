import React from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth, canAccess } from '../contexts/AuthContext'
import { useLanguage } from '../i18n/LanguageContext'
import { useOperational } from '../contexts/OperationalContext'
import { useExpedicao, useProducao } from '../hooks/useData'
import { formatCanonicalEfficiency } from '../lib/requestGuard'
import { Icons } from '../components/Icons'
import type { TKey } from '../i18n/translations'

const QUICK: { path: string; Icon: React.FC<{ className?: string }> }[] = [
  { path: '/historico',       Icon: Icons.Trend },
  { path: '/estoque',         Icon: Icons.Box },
  { path: '/rastreabilidade', Icon: Icons.Radio },
  { path: '/logistica',       Icon: Icons.Route },
  { path: '/iot',             Icon: Icons.Cpu },
  { path: '/nps',             Icon: Icons.Star },
]

export default function Home() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { t, lang } = useLanguage()
  const { selectedDate, selectedPlantFilter, selectedPlant, dateDisplayLabel } = useOperational()
  const { stats } = useExpedicao(selectedDate, selectedPlantFilter)
  const { resumo } = useProducao(selectedDate, selectedPlantFilter)

  const plant = selectedPlant
  const quick = QUICK.filter(q => canAccess(user?.perfil, q.path))
  const effDisponivel = Boolean(resumo.eficiencia_disponivel)
  const effValor = resumo.eficiencia_pct ?? (effDisponivel ? resumo.eficiencia : null)
  const effLabel = formatCanonicalEfficiency(effValor, effDisponivel)
  const slaVal = stats.sla_dia_pct
  const slaLabel = slaVal !== null && slaVal !== undefined ? `${Math.round(slaVal)}%` : '—'

  const copy = {
    pt: {
      unit: 'Unidade ativa',
      eff: 'Eficiência',
      sla: 'SLA no Prazo',
      done: 'Expedidos',
      vol: 'Saída',
      c1Badge: `${stats.atrasados} em atraso · ${stats.no_prazo + stats.concluidos} regulares`,
      c2Badge: `SLA ${slaLabel} · Meta ≥ 94%`,
      c3Badge: `${(resumo.entrada_total / 1000).toFixed(1)}t entrada → ${(resumo.saida_total / 1000).toFixed(1)}t saída`,
    },
    en: {
      unit: 'Active plant',
      eff: 'Efficiency',
      sla: 'On-Time SLA',
      done: 'Shipped',
      vol: 'Outflow',
      c1Badge: `${stats.atrasados} delayed · ${stats.no_prazo + stats.concluidos} on track`,
      c2Badge: `SLA ${slaLabel} · Target ≥ 94%`,
      c3Badge: `${(resumo.entrada_total / 1000).toFixed(1)}t in → ${(resumo.saida_total / 1000).toFixed(1)}t out`,
    },
    fr: {
      unit: 'Usine active',
      eff: 'Efficacité',
      sla: 'SLA à temps',
      done: 'Expédiés',
      vol: 'Sortie',
      c1Badge: `${stats.atrasados} en retard · ${stats.no_prazo + stats.concluidos} conformes`,
      c2Badge: `SLA ${slaLabel} · Objectif ≥ 94%`,
      c3Badge: `${(resumo.entrada_total / 1000).toFixed(1)}t entrée → ${(resumo.saida_total / 1000).toFixed(1)}t sortie`,
    },
  }[lang]

  const cards: {
    path: string
    Icon: React.FC<{ className?: string }>
    title: TKey
    desc: TKey
    metric: string
    ok: boolean
  }[] = [
    {
      path: '/expedicao',
      Icon: Icons.Truck,
      title: 'home.p1.title',
      desc: 'home.p1.desc',
      metric: copy.c1Badge,
      ok: stats.atrasados === 0,
    },
    {
      path: '/dashboard',
      Icon: Icons.Clipboard,
      title: 'home.p2.title',
      desc: 'home.p2.desc',
      metric: copy.c2Badge,
      ok: slaVal === null || slaVal === undefined || slaVal >= 90,
    },
    {
      path: '/producao',
      Icon: Icons.Factory,
      title: 'home.p3.title',
      desc: 'home.p3.desc',
      metric: copy.c3Badge,
      ok: effDisponivel && (effValor ?? 0) >= 94,
    },
  ]

  return (
    <div className="w-full max-w-6xl mx-auto space-y-6" style={{ animation: 'var(--animate-in)' }}>
      {/* MyElis Compact Data Hero */}
      <section className="home-hero !p-6 sm:!p-8 md:!p-10">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-white/15 border border-white/25 mb-3">
              <Icons.Building className="w-3.5 h-3.5" />
              <span>{copy.unit}: <strong>{plant.name} ({plant.uf})</strong> · {dateDisplayLabel}</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-light tracking-tight mb-1.5">{t('home.welcome')}</h1>
            <p className="text-xs sm:text-sm text-white/85 mb-6">{t('home.welcomeSub')}</p>

            <div className="flex flex-col sm:flex-row flex-wrap gap-2.5">
              {canAccess(user?.perfil, '/dashboard') && (
                <button
                  onClick={() => navigate('/dashboard')}
                  className="w-full sm:w-auto justify-center px-5 py-2.5 rounded-xl text-sm font-bold bg-white transition-all hover:scale-[1.02] shadow-md flex items-center gap-2"
                  style={{ color: 'var(--brand-navy)' }}
                >
                  {t('home.ctaPanel')}
                  <Icons.ArrowUpRight className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate('/tv')}
                className="w-full sm:w-auto justify-center px-5 py-2.5 rounded-xl text-sm font-semibold text-white transition-all hover:bg-white/20 flex items-center gap-2"
                style={{ background: 'rgba(255,255,255,.13)', border: '1px solid rgba(255,255,255,.3)' }}
              >
                <Icons.Tv className="w-4 h-4" />
                {t('home.ctaTV')}
              </button>
            </div>
          </div>

          {/* Live Pulse Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2.5 lg:w-[340px] shrink-0">
            <HeroMetric label={copy.eff} value={effLabel} warn={effDisponivel && (effValor ?? 0) < 94} />
            <HeroMetric label={copy.sla} value={slaLabel} warn={slaVal !== null && slaVal !== undefined && slaVal < 85} />
            <HeroMetric label={copy.done} value={`${stats.concluidos}/${stats.total}`} />
            <HeroMetric label={copy.vol} value={`${(resumo.saida_total / 1000).toFixed(1)}t`} />
          </div>
        </div>
      </section>

      {/* 3 MyElis Signature Cards (clickable, data-backed) */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {cards.map(c => {
          const allowed = canAccess(user?.perfil, c.path)
          return (
            <button
              key={c.path}
              type="button"
              onClick={() => allowed && navigate(c.path)}
              className={`home-card text-center flex flex-col items-center ${allowed ? 'cursor-pointer' : 'opacity-70 cursor-default'}`}
            >
              <div className="home-card-icon text-white">
                <c.Icon className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-bold mb-1.5" style={{ color: 'var(--color-text-primary)' }}>
                {t(c.title)}
              </h3>
              <p className="text-xs leading-relaxed mb-4 max-w-[26ch]" style={{ color: 'var(--color-text-secondary)' }}>
                {t(c.desc)}
              </p>
              <span
                className="mt-auto px-3 py-1 rounded-full text-[11px] font-mono font-semibold"
                style={{
                  background: c.ok ? 'rgba(16,185,129,0.10)' : 'rgba(245,158,11,0.12)',
                  color: c.ok ? 'var(--color-status-ok)' : 'var(--color-status-warning)',
                }}
              >
                {c.metric}
              </span>
            </button>
          )
        })}
      </section>

      {/* Compact Module Strip */}
      {quick.length > 0 && (
        <section>
          <h4 className="text-[11px] font-bold uppercase tracking-widest mb-2.5" style={{ color: 'var(--color-text-muted)' }}>
            {t('home.quick')}
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {quick.map(({ path, Icon }) => (
              <button key={path} onClick={() => navigate(path)} className="home-quick !py-2.5 !px-2.5" title={t(`nav.${path}` as TKey)}>
                <span className="kpi-icon-box !w-7 !h-7"><Icon className="w-3.5 h-3.5" /></span>
                <span className="truncate text-[11px]">{t(`nav.${path}` as TKey)}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function HeroMetric({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div
      className="rounded-xl px-3.5 py-2.5 backdrop-blur-md border"
      style={{
        background: warn ? 'rgba(239,68,68,0.22)' : 'rgba(255,255,255,0.13)',
        borderColor: warn ? 'rgba(254,202,202,0.45)' : 'rgba(255,255,255,0.22)',
      }}
    >
      <p className="text-[10px] uppercase tracking-wider text-white/75 font-semibold truncate">{label}</p>
      <p className="text-xl font-mono font-extrabold text-white mt-0.5">{value}</p>
    </div>
  )
}
