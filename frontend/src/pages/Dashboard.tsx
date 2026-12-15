import { useExpedicao, useProducao } from '../hooks/useData'
import { apiFetch } from '../lib/supabase'
import { exportToPDF } from '../lib/exportUtils'
import { useState, useEffect, useCallback } from 'react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import { HelpIcon } from '../components/HelpIcon'
import DatePicker from '../components/DatePicker'
import KPIDetailModal from '../components/KPIDetailModal'
import type { ModalVariant } from '../components/KPIDetailModal'
import IngestionModal from '../components/IngestionModal'
import { useOmnichannel } from '../components/NotificationPreviewModal'
import { useToast } from '../contexts/ToastContext'

export default function Dashboard() {
  const [selectedDate, setSelectedDate] = useState<string>('')
  const [escopoROI, setEscopoROI] = useState<'planta' | 'regional'>('planta')
  const [showIngestion, setShowIngestion] = useState(false)
  const { expedicoes, stats } = useExpedicao(selectedDate)
  const { resumo, porCliente, tendencia7d, custoOculto } = useProducao(selectedDate)
  const [insights, setInsights] = useState<string>('')
  const [activeModal, setActiveModal] = useState<ModalVariant | null>(null)
  const { dispatchAlert, sending } = useOmnichannel()
  const toast = useToast()

  const loadInsights = useCallback(() => {
    const d = selectedDate ? `?date=${selectedDate}` : ''
    apiFetch<{ data: { insights: string } }>(`/ai/insights${d}`)
      .then(r => setInsights(r.data.insights))
      .catch(() => {})
  }, [selectedDate])

  useEffect(() => {
    loadInsights()
    window.addEventListener('data-refresh', loadInsights)
    return () => window.removeEventListener('data-refresh', loadInsights)
  }, [loadInsights])

  const debitoD1 = resumo.debito_d1_pcs
  const penaltiEficiencia = resumo.penalidade_d1_pct
  const eficienciaReal = resumo.eficiencia_real

  const efColor = eficienciaReal >= 94 ? 'var(--color-verde-sustentavel)' : 'var(--color-status-danger)'
  const andamentoPct = stats.total > 0 ? ((stats.concluidos / stats.total) * 100).toFixed(1) : '0.0'

  const multEscopo = escopoROI === 'regional' ? 5 : 1
  const custoEscopoMensal = custoOculto.total_mensal * multEscopo
  const economiaEscopoMensal = custoOculto.economia_mensal_planta * multEscopo
  const economiaEscopoAnual =
    escopoROI === 'regional'
      ? custoOculto.economia_anual_regional_5_plantas
      : custoOculto.economia_anual_planta

  const chartData =
    tendencia7d.length > 0
      ? tendencia7d
      : [{ name: 'Hoje', label: 'Hoje', eficiencia: Number(resumo.eficiencia.toFixed(1)) || 92 }]

  return (
    <div className="space-y-5 sm:space-y-6 relative" style={{ animation: 'var(--animate-in)' }} id="dashboard-view">
      {/* Top Executive Toolbar */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center mb-1 gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold m-0" style={{ color: 'var(--color-text-primary)' }}>
            Visão Executiva & Impacto Operacional
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
            Monitoramento em tempo real de SLA, Eficiência Real (D-1) e proteção de margem
          </p>
        </div>

        <div className="w-full lg:w-auto flex flex-wrap gap-2 items-center">
          {/* Escopo Regional CNN Toggle */}
          <div
            className="w-full sm:w-auto grid grid-cols-2 sm:flex rounded-lg p-1 text-xs font-bold"
            style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
          >
            <button
              onClick={() => setEscopoROI('planta')}
              className="px-2.5 py-1.5 rounded-md transition-all text-center"
              style={{
                background: escopoROI === 'planta' ? 'var(--color-elis-teal)' : 'transparent',
                color: escopoROI === 'planta' ? '#fff' : 'var(--color-text-secondary)',
              }}
            >
              🏭 Planta CNN
            </button>
            <button
              onClick={() => setEscopoROI('regional')}
              className="px-2.5 py-1.5 rounded-md transition-all text-center"
              style={{
                background: escopoROI === 'regional' ? 'var(--color-elis-teal)' : 'transparent',
                color: escopoROI === 'regional' ? '#fff' : 'var(--color-text-secondary)',
              }}
              title="Projeção escalada para 5 plantas da Regional CNN"
            >
              🌎 Regional CNN (5x)
            </button>
          </div>

          <button
            onClick={() => setShowIngestion(true)}
            className="flex-1 sm:flex-initial justify-center px-3 py-2 rounded-lg text-xs font-bold transition-transform hover:scale-105 flex items-center gap-1.5 whitespace-nowrap"
            style={{
              background: 'var(--color-surface-2)',
              color: 'var(--color-elis-teal)',
              border: '1px solid rgba(0, 155, 152, 0.3)',
            }}
          >
            🔄 Sync COALA / Excel
          </button>

          <button
            onClick={() => {
              exportToPDF('dashboard-view', `relatorio_executivo_elis_${selectedDate || 'hoje'}.pdf`)
              toast.info('Gerando PDF Executivo', 'O download iniciará em instantes.')
            }}
            className="flex-1 sm:flex-initial justify-center px-3 py-2 rounded-lg text-xs font-semibold transition-transform hover:scale-105 flex items-center gap-1.5 whitespace-nowrap"
            style={{
              background: 'var(--color-surface-2)',
              color: 'var(--color-text-secondary)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            📄 Exportar PDF
          </button>

          <DatePicker value={selectedDate} onChange={setSelectedDate} placeholder="Hoje" />
        </div>
      </div>

      {/* ALERTA GLOBAL DE DÉBITO D-1 (Calculado de forma real a partir do dia anterior) */}
      {debitoD1 > 0 && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3.5 sm:p-4 flex items-start gap-3 sm:gap-4">
          <div className="text-xl sm:text-2xl mt-0.5 shrink-0">🚨</div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4">
              <div>
                <h2 className="text-red-400 font-bold text-xs sm:text-sm inline-flex flex-wrap items-center m-0 leading-snug">
                  <span>Pressão de Capacidade: Carga Herdada do Turno Anterior (Débito D-1)</span>
                  <HelpIcon text="Calculado automaticamente sobre o saldo de peso recebido ontem (D-1) que não foi expedido. Esse passivo consome horas de lavagem/calandra hoje, reduzindo a Eficiência Real." />
                </h2>
                <p className="text-red-400/85 text-xs mt-1 leading-relaxed max-w-3xl">
                  Passivo auditado de <strong>{debitoD1.toLocaleString('pt-BR')} peças</strong> (
                  <strong>{resumo.debito_d1_kg.toLocaleString('pt-BR')} kg</strong>) herdadas de ontem,
                  comprimindo a capacidade líquida de hoje em <strong>-{penaltiEficiencia.toFixed(1)}%</strong>. Conclua expedições prioritárias para diluir o impacto.
                </p>
              </div>
              <button
                disabled={sending}
                onClick={() => {
                  const text =
                    `🚨 *ALERTA OPERACIONAL: DÉBITO D-1 (PLANTA CNN)* 🚨\n\n` +
                    `A planta iniciou o ciclo com passivo herdado do dia anterior.\n\n` +
                    `📉 *Carga Herdada:* ${debitoD1.toLocaleString('pt-BR')} peças (${resumo.debito_d1_kg.toLocaleString('pt-BR')} kg)\n` +
                    `⚠️ *Impacto na Capacidade:* -${penaltiEficiencia.toFixed(1)}%\n` +
                    `⚡ *Eficiência Real Atual:* ${eficienciaReal.toFixed(1)}% (Meta: ≥ 94%)\n` +
                    `🔴 *Expedições em Atraso:* ${stats.atrasados}\n\n` +
                    `Recomendação: Priorizar doca hospitalar e balancear secagem.\n_Dataelytics Elis • Regional CNN_`

                  dispatchAlert({
                    titulo: 'Alerta Executivo de Débito D-1',
                    mensagem: text,
                    cliente: 'Diretoria & Supervisão CNN',
                    tipo: 'atrasado',
                  })
                }}
                className="w-full sm:w-auto flex items-center justify-center gap-2 whitespace-nowrap px-4 py-2.5 rounded-lg text-xs font-bold transition-transform hover:scale-105 shadow-lg disabled:opacity-50 shrink-0"
                style={{ background: '#25D366', color: 'white' }}
                title="Registrar e disparar alerta omnichannel"
              >
                <span>📲</span>
                {sending ? 'Registrando...' : 'Notificar Gestão'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* KPI Row — clicável para abrir modal detalhado */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <KPICard
          label="Andamento Doca"
          value={`${andamentoPct}%`}
          icon="🚀"
          variant={parseFloat(andamentoPct) === 100 ? 'success' : 'info'}
          onClick={() => setActiveModal('andamento')}
        />
        <KPICard label="Cargas Previstas" value={stats.total} icon="📋" onClick={() => setActiveModal('total')} />
        <KPICard label="Expedidas" value={stats.concluidos} icon="✅" variant="success" onClick={() => setActiveModal('expedidos')} />
        <KPICard label="Em Atraso" value={stats.atrasados} icon="🔴" variant="danger" onClick={() => setActiveModal('atrasados')} />
        <KPICard
          label="Eficiência Real"
          value={`${eficienciaReal.toFixed(1)}%`}
          icon="⚡"
          variant={eficienciaReal >= 94 ? 'success' : 'danger'}
          className="col-span-2 lg:col-span-1"
          onClick={() => setActiveModal('eficiencia')}
        />
      </div>

      {/* Tendência Real de 7 Dias + Calculadora Executiva de Custo Oculto & ROI */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Gráfico Real de 7 Dias */}
        <div className="lg:col-span-2 card-glass p-4 sm:p-6">
          <div className="flex flex-wrap justify-between items-start sm:items-center gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold flex items-center gap-2 m-0" style={{ color: 'var(--color-text-primary)' }}>
                📈 Tendência Real de Eficiência (Últimos 7 dias)
              </h3>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                Série histórica calculada diretamente do banco (Saída / Entrada diária vs. Meta 94%)
              </p>
            </div>
            <span
              className="text-[10px] font-mono px-2.5 py-1 rounded-full font-bold shrink-0"
              style={{ background: 'rgba(250, 204, 21, 0.14)', color: '#FACC15' }}
            >
              Linha Meta: 94%
            </span>
          </div>

          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorEf" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#009B98" stopOpacity={0.65} />
                    <stop offset="95%" stopColor="#009B98" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="label"
                  stroke="var(--color-text-muted)"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={16}
                  interval="preserveStartEnd"
                />
                <YAxis
                  stroke="var(--color-text-muted)"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  domain={[(dataMin: number) => Math.max(0, Math.floor(dataMin - 6)), 100]}
                  unit="%"
                />
                <Tooltip
                  formatter={(val: any) => [`${Number(val).toFixed(1)}%`, 'Eficiência']}
                  contentStyle={{
                    background: 'var(--color-surface-1)',
                    border: '1px solid var(--glass-border)',
                    borderRadius: '10px',
                    color: 'var(--color-text-primary)',
                    fontSize: '12px',
                  }}
                />
                <ReferenceLine y={94} stroke="#FACC15" strokeDasharray="4 4" strokeWidth={1.5} />
                <Area
                  type="monotone"
                  dataKey="eficiencia"
                  stroke="#00C9C5"
                  fillOpacity={1}
                  fill="url(#colorEf)"
                  strokeWidth={2.5}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Impacto Financeiro & ROI Escalável */}
        <div className="card-glass p-4 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <h3 className="text-sm font-semibold inline-flex items-center m-0" style={{ color: 'var(--color-text-primary)' }}>
                💰 Custo Oculto & ROI
                <HelpIcon text="Calculado sobre os atrasos reais e rotas avulsas registradas nos últimos 30 dias. Ao alternar para Regional CNN (5x), projeta o ganho anual de escala corporativa." />
              </h3>
              <span
                className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                style={{ background: 'rgba(0,155,152,0.15)', color: 'var(--color-elis-teal)' }}
              >
                {escopoROI === 'regional' ? '5 Plantas CNN' : '1 Planta (CNN)'}
              </span>
            </div>
            <p className="text-[11px] mb-3" style={{ color: 'var(--color-text-muted)' }}>
              {custoOculto.atrasos_30d * multEscopo} atrasos • {custoOculto.rotas_avulsas_30d * multEscopo} rota(s) avulsa(s) em 30d
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5 mb-3">
            <div className="bg-red-500/10 border border-red-500/25 rounded-xl p-3 text-center">
              <span className="text-[10px] uppercase tracking-wider font-bold text-red-400">
                Custo Oculto Mensal (30d)
              </span>
              <div className="text-2xl font-mono font-extrabold text-red-400 mt-0.5">
                R$ {custoEscopoMensal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>

            <div
              className="rounded-xl p-3 text-center"
              style={{
                background: 'rgba(16, 185, 129, 0.10)',
                border: '1px solid rgba(16, 185, 129, 0.28)',
              }}
            >
              <span className="text-[10px] uppercase tracking-wider font-bold" style={{ color: 'var(--color-status-ok)' }}>
                Economia Anual Projetada com Dataelytics
              </span>
              <div className="text-xl font-mono font-extrabold mt-0.5" style={{ color: 'var(--color-status-ok)' }}>
                R$ {economiaEscopoAnual.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}/ano
              </div>
              <span className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
                (~R$ {economiaEscopoMensal.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}/mês poupados)
              </span>
            </div>
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between" style={{ color: 'var(--color-text-muted)' }}>
              <span>Combustível Rotas Extras</span>
              <span className="font-mono">
                R$ {(custoOculto.combustivel_extra * multEscopo).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}
              </span>
            </div>
            <div className="flex justify-between" style={{ color: 'var(--color-text-muted)' }}>
              <span>Horas Extras Operação/Frota</span>
              <span className="font-mono">
                R$ {(custoOculto.horas_extras * multEscopo).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Middle row: Efficiency bar + quick stats */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 card-glass p-4 sm:p-6">
          <h3 className="text-sm font-semibold mb-4 flex items-center gap-2" style={{ color: 'var(--color-text-primary)' }}>
            ⚡ Eficiência da Planta (Bruta vs. Real)
            <HelpIcon text="A Barra Superior mostra a Eficiência Bruta (Saída / Entrada de hoje). A Barra Principal desconta o peso da carga herdada de ontem (Débito D-1) frente à meta corporativa de 94%." />
          </h3>
          <div className="flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-6 mb-4">
            <div>
              <p className="font-mono text-3xl sm:text-4xl font-bold" style={{ color: efColor }}>
                {eficienciaReal.toFixed(1)}%
              </p>
              <p className="text-xs mt-1" style={{ color: 'var(--color-text-muted)' }}>
                Meta Corporativa: ≥ 94%
              </p>
            </div>
            <div className="flex-1 space-y-3">
              {/* Barra 1: Eficiência Bruta */}
              <div>
                <div className="flex justify-between text-[11px] mb-1 font-medium" style={{ color: 'var(--color-text-secondary)' }}>
                  <span>Eficiência Bruta (Fluxo do Dia)</span>
                  <span className="font-mono">{resumo.eficiencia.toFixed(1)}%</span>
                </div>
                <div className="progress-track" style={{ background: 'var(--color-surface-3)', height: '18px' }}>
                  <div
                    className="progress-fill opacity-75"
                    style={{
                      width: `${Math.min(100, resumo.eficiencia)}%`,
                      background: 'var(--color-text-muted)',
                      height: '100%',
                    }}
                  />
                </div>
              </div>

              {/* Barra 2: Eficiência Real */}
              <div>
                <div className="flex justify-between text-[11px] mb-1 font-medium">
                  <span className="flex items-center gap-1" style={{ color: 'var(--color-text-primary)' }}>
                    Eficiência Real
                    {penaltiEficiencia > 0 && (
                      <span className="text-red-400 font-bold ml-1">(-{penaltiEficiencia.toFixed(1)}% D-1)</span>
                    )}
                  </span>
                  <span className="font-mono font-bold" style={{ color: efColor }}>
                    {eficienciaReal.toFixed(1)}%
                  </span>
                </div>
                <div className="progress-track relative" style={{ background: 'rgba(239, 68, 68, 0.1)', height: '24px' }}>
                  <div
                    className={`progress-fill ${eficienciaReal >= 94 ? 'meta-ok' : ''}`}
                    style={{ width: `${Math.min(100, eficienciaReal)}%`, background: efColor, height: '100%' }}
                  >
                    {eficienciaReal.toFixed(1)}%
                  </div>
                  <div
                    className="absolute top-0 bottom-0 flex flex-col justify-center transition-all"
                    style={{ left: '94%', zIndex: 10 }}
                    title="Meta: 94%"
                  >
                    <div className="h-[140%] w-[3px] absolute -top-[20%] bg-yellow-400 shadow-[0_0_10px_rgba(250,204,21,0.8)] rounded-full" />
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3 mt-4">
            <MiniStat label="Recebido Hoje" value={`${(resumo.entrada_total / 1000).toFixed(1)}t`} color="var(--color-status-info)" />
            <MiniStat label="Expedido Hoje" value={`${(resumo.saida_total / 1000).toFixed(1)}t`} color="var(--color-elis-teal)" />
            <MiniStat label="Saldo em Planta" value={`${(resumo.pendente / 1000).toFixed(1)}t`} color="var(--color-status-warning)" />
          </div>
        </div>

        {/* Expedition quick view */}
        <div className="card-glass p-4 sm:p-6">
          <h3 className="text-sm font-semibold mb-4" style={{ color: 'var(--color-text-primary)' }}>
            🚚 Farol da Expedição Hoje
          </h3>
          <div className="space-y-3">
            <StatRow label="No Prazo" value={stats.no_prazo} dot="ok" />
            <StatRow label="Próximo do Limite (≤30m)" value={stats.proximos} dot="warning" />
            <StatRow label="Atrasados" value={stats.atrasados} dot="danger" />
            <StatRow label="Concluídos" value={stats.concluidos} dot="done" />
            <hr className="border-white/5 my-2" />
            <StatRow label="Total de Cargas" value={stats.total} bold />
          </div>
        </div>
      </div>

      {/* AI Insights 360° */}
      {insights && (
        <div className="ai-panel p-4 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-semibold flex items-center gap-2 m-0" style={{ color: 'var(--color-elis-teal)' }}>
              🤖 Síntese Executiva IA (360°)
              <span
                className="text-[10px] px-2 py-0.5 rounded-full font-bold"
                style={{ background: 'rgba(0,155,152,0.15)', color: 'var(--color-elis-teal)' }}
              >
                Tempo Real
              </span>
            </h3>
            <button
              onClick={() => window.dispatchEvent(new CustomEvent('open-ai'))}
              className="text-xs font-bold hover:underline text-left sm:text-right"
              style={{ color: 'var(--color-elis-teal)' }}
            >
              Abrir Copiloto Interativo →
            </button>
          </div>
          <div className="space-y-3">
            {insights.split('\n\n').map((paragraph, i) => {
              const pText = paragraph.trim()
              if (!pText) return null

              let borderColor = 'var(--color-elis-teal)'
              if (pText.includes('⚠️') || pText.includes('🔴') || pText.toLowerCase().includes('atras')) {
                borderColor = 'var(--color-status-danger)'
              } else if (pText.includes('⏰') || pText.includes('📦') || pText.toLowerCase().includes('estoque')) {
                borderColor = 'var(--color-status-warning)'
              } else if (pText.includes('💰') || pText.includes('📈')) {
                borderColor = 'var(--color-status-info)'
              }

              return (
                <div
                  key={i}
                  className="p-3.5 sm:p-4 rounded-lg transition-all"
                  style={{
                    background: 'var(--color-surface-2)',
                    border: '1px solid var(--border-subtle)',
                    borderLeft: `3px solid ${borderColor}`,
                  }}
                >
                  <div className="text-xs sm:text-sm leading-relaxed whitespace-pre-line" style={{ color: 'var(--color-text-secondary)' }}>
                    {pText.split('**').map((part, j) =>
                      j % 2 === 1 ? (
                        <strong key={j} style={{ color: 'var(--color-text-primary)', fontWeight: 700 }}>
                          {part}
                        </strong>
                      ) : (
                        <span key={j}>{part}</span>
                      )
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {activeModal && (
        <KPIDetailModal
          variant={activeModal}
          onClose={() => setActiveModal(null)}
          expedicoes={expedicoes}
          stats={stats}
          resumo={resumo}
          porCliente={porCliente}
        />
      )}

      {showIngestion && <IngestionModal onClose={() => setShowIngestion(false)} />}
    </div>
  )
}

function KPICard({
  label,
  value,
  icon,
  variant,
  className = '',
  onClick,
}: {
  label: string
  value: string | number
  icon: string
  variant?: string
  className?: string
  onClick?: () => void
}) {
  return (
    <div
      className={`kpi-card ${variant || ''} ${className}`}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={e => e.key === 'Enter' && onClick?.()}
    >
      <div className="flex items-center justify-between mb-1.5 sm:mb-2">
        <span className="text-[11px] sm:text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
          {label}
        </span>
        <span className="text-base sm:text-lg">{icon}</span>
      </div>
      <p className="font-mono text-xl sm:text-2xl font-bold" style={{ color: 'var(--color-text-primary)' }}>
        {value}
      </p>
      <span className="text-[10px] mt-1 block" style={{ color: 'var(--color-text-muted)', opacity: 0.65 }}>
        Clique para detalhes
      </span>
    </div>
  )
}

function MiniStat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="text-center p-2.5 sm:p-3 rounded-lg" style={{ background: 'var(--color-surface-3)' }}>
      <p className="font-mono text-base sm:text-lg font-bold" style={{ color }}>
        {value}
      </p>
      <p className="text-[10px] mt-1 leading-tight" style={{ color: 'var(--color-text-muted)' }}>
        {label}
      </p>
    </div>
  )
}

function StatRow({ label, value, dot, bold }: { label: string; value: number; dot?: string; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        {dot && <span className={`status-dot ${dot}`} />}
        <span
          className={`text-sm ${bold ? 'font-semibold' : ''}`}
          style={{ color: bold ? 'var(--color-text-primary)' : 'var(--color-text-secondary)' }}
        >
          {label}
        </span>
      </div>
      <span
        className={`font-mono text-sm ${bold ? 'font-bold' : 'font-medium'}`}
        style={{ color: 'var(--color-text-primary)' }}
      >
        {value}
      </span>
    </div>
  )
}
