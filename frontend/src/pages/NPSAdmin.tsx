import { useState, useEffect } from 'react'
import { apiFetch } from '../lib/supabase'
import { Icons } from '../components/Icons'

interface NPSComentario {
  nota: number
  comentario: string
  created_at: string
  pagina: string
}

interface NPSData {
  nps_score: number
  total: number
  promotores: number
  neutros: number
  detratores: number
  comentarios: NPSComentario[]
}

export default function NPSAdmin() {
  const [data, setData] = useState<NPSData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiFetch<{ data: NPSData }>('/nps/resumo')
      .then(res => setData(res.data))
      .catch(e => console.error(e))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <div className="p-8 text-center text-xs" style={{ color: 'var(--color-text-muted)' }}>Carregando NPS...</div>
  if (!data) return <div className="p-8 text-center text-xs text-red-500">Erro ao carregar dados NPS</div>

  const npsColor =
    data.nps_score >= 75 ? 'var(--color-status-ok)' :
    data.nps_score >= 50 ? 'var(--color-status-warning)' :
    'var(--color-status-danger)'

  const pct = (n: number) => (data.total > 0 ? Math.round((n / data.total) * 100) : 0)

  return (
    <div className="space-y-5" style={{ animation: 'var(--animate-in)' }}>
      <h2 className="text-lg sm:text-xl font-bold tracking-tight" style={{ color: 'var(--color-text-primary)' }}>
        Satisfação Interna (NPS)
      </h2>

      {/* Score + Distribution */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card-glass p-5 flex flex-col justify-between">
          <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-muted)' }}>
            Score NPS (30d)
          </span>
          <p className="font-mono text-5xl font-extrabold my-2" style={{ color: npsColor }}>
            {data.nps_score}
          </p>
          <span className="text-xs font-mono" style={{ color: 'var(--color-text-muted)' }}>
            {data.total} respostas
          </span>
        </div>

        <NPSTile label="Promotores (9–10)" count={data.promotores} pct={pct(data.promotores)} color="var(--color-status-ok)" />
        <NPSTile label="Neutros (7–8)" count={data.neutros} pct={pct(data.neutros)} color="var(--color-status-warning)" />
        <NPSTile label="Detratores (0–6)" count={data.detratores} pct={pct(data.detratores)} color="var(--color-status-danger)" />
      </div>

      {/* Recent Feedback */}
      <div className="card-glass p-5">
        <div className="flex items-center gap-2 mb-3">
          <Icons.Star className="w-4 h-4 text-[#1E6FB8]" />
          <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-secondary)' }}>
            Feedbacks Recentes
          </h3>
        </div>
        {data.comentarios?.length === 0 ? (
          <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>Nenhum comentário registrado.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.comentarios?.map((c, i) => {
              const badgeColor = c.nota >= 9 ? 'var(--color-status-ok)' : c.nota >= 7 ? 'var(--color-status-warning)' : 'var(--color-status-danger)'
              return (
                <div key={i} className="p-3.5 rounded-xl border flex items-start gap-3" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--border-subtle)' }}>
                  <span className="px-2 py-1 rounded-lg font-mono text-xs font-extrabold shrink-0" style={{ background: `${badgeColor}18`, color: badgeColor }}>
                    {c.nota}/10
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium leading-relaxed" style={{ color: 'var(--color-text-primary)' }}>
                      {c.comentario}
                    </p>
                    <p className="text-[10px] mt-1 font-mono" style={{ color: 'var(--color-text-muted)' }}>
                      {new Date(c.created_at).toLocaleDateString('pt-BR')} · {c.pagina}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

function NPSTile({ label, count, pct, color }: { label: string; count: number; pct: number; color: string }) {
  return (
    <div className="card-glass p-5 flex flex-col justify-between">
      <span className="text-xs font-semibold" style={{ color: 'var(--color-text-secondary)' }}>{label}</span>
      <div className="flex items-baseline justify-between my-3">
        <span className="font-mono text-3xl font-extrabold" style={{ color }}>{count}</span>
        <span className="font-mono text-xs font-bold" style={{ color: 'var(--color-text-muted)' }}>{pct}%</span>
      </div>
      <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--color-surface-3)' }}>
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  )
}
